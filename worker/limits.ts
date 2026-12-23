/** Limits on how many questions are answered. Days are UTC, like the AI quota. */

export interface Limits {
  perMinute: number;
  perVisitorDay: number;
  perDay: number;
}

export interface Refusal {
  error: string;
  retryAfter: number; // seconds
}

/** Run one SQL statement and return its rows. */
export type Query = (sql: string, ...values: (string | number)[]) => Record<string, unknown>[];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function createTable(query: Query): void {
  query("CREATE TABLE IF NOT EXISTS hits (visitor TEXT NOT NULL, at INTEGER NOT NULL)");
}

/** Count a question and return null, or say why it is one too many. */
export function takeQuestion(
  query: Query,
  limits: Limits,
  visitor: string,
  now: number
): Refusal | null {
  const today = now - (now % DAY);
  query("DELETE FROM hits WHERE at < ?", Math.min(today, now - MINUTE));
  const count = (where: string, ...values: (string | number)[]) =>
    Number(query(`SELECT COUNT(*) AS n FROM hits WHERE ${where}`, ...values)[0].n);
  const refuse = (error: string, until: number) => ({
    error,
    retryAfter: Math.ceil((until - now) / 1000),
  });

  if (count("at >= ?", today) >= limits.perDay) {
    return refuse("The coach has answered all it can for today.", today + DAY);
  }
  if (count("visitor = ? AND at >= ?", visitor, today) >= limits.perVisitorDay) {
    return refuse("You have asked all your questions for today.", today + DAY);
  }
  if (count("visitor = ? AND at > ?", visitor, now - MINUTE) >= limits.perMinute) {
    return refuse("Too many questions at once. Wait a minute and try again.", now + MINUTE);
  }
  query("INSERT INTO hits (visitor, at) VALUES (?, ?)", visitor, now);
  return null;
}
