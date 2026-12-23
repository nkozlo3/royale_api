import { element } from "/static/js/dom.js";
import { setUpDeckInput } from "./deck_input.js";

const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const send = form.querySelector("button");
const log = document.getElementById("chat-log");
const starters = document.getElementById("chat-starters");
const model = document.getElementById("chat-model");
const CAPTCHA_FAILED = "The check that you are not a bot failed. Reload the page and try again.";
const captcha = createCaptcha(document.getElementById("chat-captcha"));

/**
 * Get the models and set up the captcha. Returns a function giving a new token,
 * as each one works for a single question.
 */
function createCaptcha(container) {
  let waiting = null; // the promise's functions while a token is being made
  const widget = fetch("/chat/api/config")
    .then((response) => response.json())
    .then(async ({ siteKey, models }) => {
      for (const [id, name] of Object.entries(models)) model.append(new Option(name, id));
      return window.turnstile.render(container, {
        sitekey: siteKey,
        action: "chat",
        theme: "dark",
        execution: "execute",
        appearance: "interaction-only",
        callback: (token) => waiting?.resolve(token),
        "error-callback": () => waiting?.reject(new Error(CAPTCHA_FAILED)),
      });
    });
  widget.catch((error) => console.error("The coach could not be set up.", error));

  return async () => {
    const id = await widget.catch(() => {
      throw new Error(CAPTCHA_FAILED);
    });
    return new Promise((resolve, reject) => {
      waiting = { resolve, reject };
      window.turnstile.reset(id);
      window.turnstile.execute(container);
    });
  };
}

const currentDeck = setUpDeckInput();
// Sent along so that follow-up questions work. The server takes at most this many.
const MAX_HISTORY = 10;
const SLOW_AFTER_MS = 10_000;
let history = [];

/** Add a message to the conversation. The text is never read as HTML. */
function addMessage(kind, text) {
  const who = kind === "user" ? "You" : "Coach";
  const message = element(
    "div",
    `message ${kind}`,
    element("span", "visually-hidden", `${who}: `),
    element("p", "", text)
  );
  log.append(message);
  log.scrollTop = log.scrollHeight;
  return message;
}

async function ask(question) {
  const token = await captcha();
  const response = await fetch("/chat/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: question,
      ...currentDeck(),
      history,
      model: model.value || null,
      captcha: token,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.reply) {
    throw new Error(data.error ?? "The coach could not answer. Please try again.");
  }
  return data;
}

async function submit() {
  const question = input.value.trim();
  if (!question || send.disabled) return;
  starters.remove();
  addMessage("user", question);
  input.value = "";
  send.disabled = true;
  const waiting = addMessage("coach waiting", "Thinking…");
  const slow = setTimeout(() => {
    waiting.querySelector("p").textContent = "Still thinking. This can take up to a minute…";
  }, SLOW_AFTER_MS);
  try {
    const { reply, signature } = await ask(question);
    waiting.remove();
    addMessage("coach", reply);
    history = [
      ...history,
      { role: "user", text: question },
      // The server only takes back answers with its signature.
      { role: "coach", text: reply, signature },
    ].slice(-MAX_HISTORY);
  } catch (error) {
    waiting.remove();
    // A TypeError means the server was not reached; its text means nothing here.
    addMessage(
      "coach failed",
      error instanceof TypeError ? "The server could not be reached." : error.message
    );
    input.value ||= question; // so that it can be sent again
  } finally {
    clearTimeout(slow);
    send.disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submit();
});

input.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  submit();
});

for (const button of starters.querySelectorAll("button")) {
  button.addEventListener("click", () => {
    input.value = button.textContent.trim();
    submit();
  });
}
