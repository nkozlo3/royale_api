const STORAGE_KEY = "coachPromoSeen";

const promo = document.getElementById("coach-promo");

let seen = false;
try {
  seen = localStorage.getItem(STORAGE_KEY) !== null;
  // Remembered as soon as it is shown: it is only for the first visit.
  localStorage.setItem(STORAGE_KEY, "1");
} catch {
  // Blocked storage: show it, it can still be dismissed.
}
promo.hidden = seen;

promo.querySelector("button").addEventListener("click", () => (promo.hidden = true));
