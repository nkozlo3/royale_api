/** Entry point of the Cloudflare Worker. Only /chat/api/* reaches it. */
import { DurableObject } from "cloudflare:workers";

import cardNotes from "../royale/chat/notes/cards.json";
import strategy from "../royale/chat/notes/strategy.md";
import { handle, type Env } from "./chat.ts";
import { createTable, takeQuestion, type Limits, type Query, type Refusal } from "./limits.ts";

/** One shared counter for the whole site, stored so that it survives restarts. */
export class Limiter extends DurableObject {
  private query: Query;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.query = (sql, ...values) => ctx.storage.sql.exec(sql, ...values).toArray();
    createTable(this.query);
  }

  take(limits: Limits, visitor: string): Refusal | null {
    return takeQuestion(this.query, limits, visitor, Date.now());
  }
}

export default {
  fetch: (request: Request, env: Env) =>
    handle(request, env, { cards: cardNotes, strategy }),
};
