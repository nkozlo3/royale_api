import { element } from "/static/js/dom.js";
import { setUpDeckInput } from "./deck_input.js";

const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const send = form.querySelector("button");
const log = document.getElementById("chat-log");
const starters = document.getElementById("chat-starters");

const currentDeck = setUpDeckInput();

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
  const response = await fetch("/chat/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: question, deck: currentDeck() }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.reply) {
    throw new Error(data.error ?? "The coach could not answer. Please try again.");
  }
  return data.reply;
}

async function submit() {
  const question = input.value.trim();
  if (!question || send.disabled) return;
  starters.remove();
  addMessage("user", question);
  input.value = "";
  send.disabled = true;
  const waiting = addMessage("coach waiting", "Thinking…");
  try {
    const reply = await ask(question);
    waiting.remove();
    addMessage("coach", reply);
  } catch (error) {
    waiting.remove();
    // A TypeError means the server was not reached; its text means nothing here.
    addMessage(
      "coach failed",
      error instanceof TypeError ? "The server could not be reached." : error.message
    );
    input.value ||= question; // so that it can be sent again
  } finally {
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
