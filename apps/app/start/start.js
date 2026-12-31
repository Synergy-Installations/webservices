// Shown while the dashboard is loading and whenever it cannot be reached.
// The app passes the page to go to as `?ziel=`, and `fehler` when it failed.
const params = new URLSearchParams(location.search);
const target = new URL(params.get("ziel"));
const offline = document.getElementById("offline");
const again = document.getElementById("again");
const RETRY_AFTER = 5_000;
const LONGEST = 10_000;
// How long the page itself may take. Apple's web view stays here without a
// word when it fails.
const LONGEST_PAGE = 30_000;

let timer;
let isTrying = false;

function waitAndRetry(after) {
  timer = setTimeout(() => {
    offline.hidden = false;
    go();
  }, after);
}

async function go() {
  if (isTrying) return;
  isTrying = true;
  clearTimeout(timer);
  try {
    // A small file of the site; only whether an answer comes back counts.
    await fetch(new URL("/robots.txt", target), {
      mode: "no-cors",
      cache: "no-store",
      signal: AbortSignal.timeout(LONGEST),
    });
    if (/^https?:$/.test(target.protocol)) location.replace(target);
    waitAndRetry(LONGEST_PAGE);
  } catch {
    offline.hidden = false;
    waitAndRetry(RETRY_AFTER);
  }
  isTrying = false;
  again.textContent = "Noch einmal";
}

again.addEventListener("click", () => {
  again.textContent = "Einen Moment …";
  go();
});
addEventListener("online", go);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) go();
});
if (params.has("fehler")) {
  offline.hidden = false;
  waitAndRetry(RETRY_AFTER);
} else {
  go();
}
