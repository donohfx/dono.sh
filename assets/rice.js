// Rice cycler (the "t" key / button in the key bar), keyboard shortcuts for the key bar, and the Halifax clock.
// The rice choice is kept in localStorage; the inline snippet in <head> applies it before first paint.
const RICES = [
  ["moon", "Moon", "#000000"],
  ["oled", "Night Atlas OLED", "#000000"],
  ["atlas", "Night Atlas", "#101816"],
  ["nord", "Nord", "#2E3440"],
  ["desert", "Desert", "#19120C"],
  ["glass", "Glass", "#1A2023"],
];
const root = document.documentElement;
const riceBtn = document.querySelector(".keys .rice");
const current = () => root.dataset.rice || "moon";
function setRice(id) {
  if (id === "moon") delete root.dataset.rice; else root.dataset.rice = id;
  try { id === "moon" ? localStorage.removeItem("rice") : localStorage.setItem("rice", id); } catch {}
  const r = RICES.find(r => r[0] === id);
  if (riceBtn) riceBtn.querySelector("span").textContent = `rice: ${r[1]}`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", r[2]);
}
function nextRice() {
  const i = RICES.findIndex(r => r[0] === current());
  setRice(RICES[(i + 1) % RICES.length][0]);
}
setRice(RICES.some(r => r[0] === current()) ? current() : "moon");
riceBtn?.addEventListener("click", nextRice);

// Keys: numbers switch pages (the "N:" tabs in the top bar, like tmux windows); letters are the
// key-bar entries for the current page, whatever their <kbd> shows.
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, textarea")) return;
  if (/^[0-9]$/.test(e.key) && !document.querySelector(".sh-in")?.value) {
    const tab = [...document.querySelectorAll(".tmux a")].find(a => a.textContent.startsWith(e.key + ":"));
    if (tab) { e.preventDefault(); tab.click(); }
    return;
  }
  // without the shell (no JS from shell.js yet), the key bar's letters still work
  if (document.querySelector(".sh-in")) return;
  for (const el of document.querySelectorAll(".keys a, .keys button")) {
    if (el.querySelector("kbd")?.textContent === e.key) { e.preventDefault(); el.click(); el.focus({ preventScroll: true }); return; }
  }
});

const clock = document.querySelector(".tmux .clock");
if (clock) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", hour: "2-digit", minute: "2-digit", hour12: false });
  const tick = () => { clock.textContent = `Halifax ${fmt.format(new Date())}`; };
  tick(); setInterval(tick, 15000);
}
