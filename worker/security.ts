/** The captcha, and signatures with the server's SIGNING_KEY. */

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const encoder = new TextEncoder();

async function hmac(key: string, text: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Marks a reply as ours, together with the question it answered. */
export function sign(key: string, question: string, reply: string): Promise<string> {
  return hmac(key, JSON.stringify(["reply", question, reply]));
}

export async function isGenuine(
  key: string,
  question: string,
  reply: string,
  signature: unknown
): Promise<boolean> {
  if (typeof signature !== "string") return false;
  const expected = await sign(key, question, reply);
  if (signature.length !== expected.length) return false;
  // Look at every character, so that the time taken says nothing.
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return difference === 0;
}

/**
 * A stand-in for the visitor's address, so that the address is not stored.
 * IPv6 users have a whole /64 of addresses, which counts as one visitor.
 */
export function visitorId(key: string, address: string): Promise<string> {
  let network = address;
  if (address.includes(":")) {
    const [head, tail = ""] = address.split("::");
    const groups = head.split(":").filter(Boolean);
    const rest = tail.split(":").filter(Boolean);
    while (address.includes("::") && groups.length + rest.length < 8) groups.push("0");
    network = [...groups, ...rest]
      .slice(0, 4)
      .map((group) => parseInt(group, 16).toString(16))
      .join(":");
  }
  return hmac(key, JSON.stringify(["visitor", network]));
}

/** Whether Cloudflare says this captcha token was solved on this site, just now. */
export async function passedCaptcha(
  secret: string,
  token: unknown,
  address: string,
  hostname: string
): Promise<boolean> {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const response = await fetch(SITEVERIFY, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: address }),
    });
    const result = (await response.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
    };
    if (result.success !== true) return false;
    // Cloudflare's test keys report a made-up site and no action.
    if (secret.startsWith("1x000")) return true;
    return result.hostname === hostname && result.action === "chat";
  } catch {
    return false; // when in doubt, refuse
  }
}
