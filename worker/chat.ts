/**
 * The chat API. Everything a visitor sends is checked here before it can cost
 * anything: the order of the checks in `answer` matters.
 */
import { DECK_SIZE, deckNote, findNotes, type Notes, type SiteData, type Slot } from "./knowledge.ts";
import type { Limits, Refusal } from "./limits.ts";
import { askModel, CoachError, DEFAULT_MODEL, MODELS, type Ai, type Turn } from "./model.ts";
import { isGenuine, passedCaptcha, sign, visitorId } from "./security.ts";

export const MAX_MESSAGE_LENGTH = 1000;
// Earlier messages sent along for follow-up questions: five questions and answers.
const MAX_HISTORY = 10;
const MAX_REPLY_LENGTH = 8000;
// Comfortably more than a question with the longest history.
const MAX_REQUEST_BYTES = 256 * 1024;

export interface Env {
  AI: Ai;
  ASSETS: { fetch(request: Request | URL | string): Promise<Response> };
  LIMITER: {
    idFromName(name: string): unknown;
    get(id: any): { take(limits: Limits, visitor: string): Promise<Refusal | null> };
  };
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY?: string;
  SIGNING_KEY?: string;
  CHAT_PER_MINUTE: string;
  CHAT_PER_VISITOR_DAY: string;
  CHAT_PER_DAY: string;
}

/** A problem with the request. The message is shown to the player. */
class Refused extends Error {
  status: number;
  headers: Record<string, string>;
  constructor(message: string, status = 400, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

/** The request body as an object, reading no more than MAX_REQUEST_BYTES of it. */
async function readBody(request: Request): Promise<Record<string, unknown>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (request.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_REQUEST_BYTES) throw new Refused("That is too much to send.", 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(await new Blob(chunks).text());
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

const isText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= limit;

/** The deck sent with a message: a card id or null per slot. */
function readDeck(value: unknown, data: SiteData): Slot[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > DECK_SIZE) throw new Refused("That is not a deck.");
  const ids = value.filter((id) => id !== null);
  if (ids.some((id) => !Number.isSafeInteger(id)) || new Set(ids).size !== ids.length) {
    throw new Refused("That is not a deck.");
  }
  const cards = new Map(data.cards.map((card) => [card.id, card]));
  return value.flatMap((id, slot): Slot[] => {
    if (id === null) return [];
    const card = cards.get(id);
    if (!card) throw new Refused("That deck has a card this site does not know.");
    return [[slot, card]];
  });
}

function readTowerTroop(value: unknown, data: SiteData): string | null {
  if (value === null || value === undefined) return null;
  const troop = data.tower_troops.find((t) => t.id === value);
  if (!troop) throw new Refused("That tower troop is not known here.");
  return troop.name;
}

/** Only models on the menu: others might cost money. */
function readModel(value: unknown): string {
  if (value === null || value === undefined) return DEFAULT_MODEL;
  if (typeof value !== "string" || !Object.hasOwn(MODELS, value)) {
    throw new Refused("That model is not available.");
  }
  return value;
}

/**
 * The browser keeps the conversation, so anyone can make one up: it must be
 * questions and answers in turn, within limits. An answer we did not sign for
 * that question is left out along with it: it could put words in the coach's mouth.
 */
async function readHistory(value: unknown, key: string): Promise<Turn[]> {
  if (value === null || value === undefined) return [];
  const problem = new Refused("Please reload the page to start a new conversation.");
  if (!Array.isArray(value) || value.length > MAX_HISTORY || value.length % 2) throw problem;
  const history: Turn[] = [];
  for (let i = 0; i < value.length; i += 2) {
    const [question, answer] = [value[i], value[i + 1]];
    if (
      question?.role !== "user" ||
      answer?.role !== "coach" ||
      !isText(question.text, MAX_MESSAGE_LENGTH) ||
      !isText(answer.text, MAX_REPLY_LENGTH)
    ) {
      throw problem;
    }
    if (await isGenuine(key, question.text, answer.text, answer.signature)) {
      history.push(["user", question.text], ["coach", answer.text]);
    }
  }
  return history;
}

// Cards and win rates change only when the site is published, which starts afresh.
const siteData = new WeakMap<Env["ASSETS"], SiteData>();

async function loadSiteData(env: Env, url: URL): Promise<SiteData> {
  let data = siteData.get(env.ASSETS);
  if (!data) {
    const response = await env.ASSETS.fetch(new URL("/win_rates.json", url));
    if (!response.ok) throw new Error(`win_rates.json: ${response.status}`);
    data = (await response.json()) as SiteData;
    siteData.set(env.ASSETS, data);
  }
  return data;
}

async function answer(request: Request, env: Env, url: URL, notes: Notes): Promise<Response> {
  // Other websites may not use the coach from their visitors' browsers.
  if (request.headers.get("Origin") !== url.origin) throw new Refused("Not allowed.", 403);
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw new Refused("Send JSON.", 415);
  }
  // Without its secrets the chat stays closed rather than unprotected.
  const { TURNSTILE_SECRET_KEY: captchaKey, SIGNING_KEY: signingKey } = env;
  if (!captchaKey || !signingKey) throw new Refused("The coach is not set up yet.", 503);

  const body = await readBody(request);
  const message = body.message;
  if (typeof message !== "string" || !message.trim()) throw new Refused("Type a message first.");
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new Refused(`Keep it under ${MAX_MESSAGE_LENGTH} characters.`);
  }
  const data = await loadSiteData(env, url);
  const slots = readDeck(body.deck, data);
  const towerTroop = readTowerTroop(body.towerTroop, data);
  const model = readModel(body.model);
  const history = await readHistory(body.history, signingKey);

  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await passedCaptcha(captchaKey, body.captcha, address, url.hostname))) {
    throw new Refused("The check that you are not a bot failed. Please try again.", 403);
  }
  // After the captcha, so that bots cannot use up everyone's questions for the day.
  const limiter = env.LIMITER.get(env.LIMITER.idFromName("chat"));
  const refusal = await limiter.take(
    {
      perMinute: Number(env.CHAT_PER_MINUTE),
      perVisitorDay: Number(env.CHAT_PER_VISITOR_DAY),
      perDay: Number(env.CHAT_PER_DAY),
    },
    await visitorId(signingKey, address)
  );
  if (refusal) {
    throw new Refused(refusal.error, 429, { "Retry-After": String(refusal.retryAfter) });
  }

  const previous = history.at(-2)?.[1] ?? "";
  const reply = (
    await askModel(
      env.AI,
      model,
      deckNote(slots, towerTroop),
      history,
      message,
      findNotes(message, previous, slots, data, notes)
    )
  ).slice(0, MAX_REPLY_LENGTH);
  return json({ reply, signature: await sign(signingKey, message, reply) });
}

export async function handle(request: Request, env: Env, notes: Notes): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/chat/api/config" && request.method === "GET") {
    return json({ siteKey: env.TURNSTILE_SITE_KEY, models: MODELS });
  }
  if (url.pathname !== "/chat/api/messages") return json({ error: "Not found." }, 404);
  if (request.method !== "POST") return json({ error: "Not allowed." }, 405, { Allow: "POST" });
  try {
    return await answer(request, env, url, notes);
  } catch (error) {
    if (error instanceof Refused) {
      return json({ error: error.message }, error.status, error.headers);
    }
    if (error instanceof CoachError) return json({ error: error.message }, 502);
    console.error("Chat failed", (error as Error)?.name, (error as Error)?.message);
    return json({ error: "The coach could not answer. Please try again." }, 500);
  }
}
