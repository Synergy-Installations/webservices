// Shown while the dashboard is loading and whenever it cannot be reached.
// The app passes the page to go to as `?ziel=`.
const target = new URL(new URLSearchParams(location.search).get("ziel"));
const offline = document.getElementById("offline");
const again = document.getElementById("again");
const RETRY_AFTER = 5_000;
const LONGEST = 10_000;

let timer;
let isTrying = false;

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
  } catch {
    offline.hidden = false;
    timer = setTimeout(go, RETRY_AFTER);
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
go();
