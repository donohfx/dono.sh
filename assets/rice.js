// Theme picker: one swatch per desktop rice. Choice is kept in localStorage; the inline snippet in <head>
// applies it before first paint.
const RICES = [
  ["atlas", "Night Atlas", "#101816", "#E2CC98"],
  ["oled", "Night Atlas OLED", "#000000", "#E2CC98"],
  ["moon", "Moon", "#000000", "#D3DBD6"],
  ["nord", "Nord", "#2E3440", "#88C0D0"],
  ["desert", "Desert", "#19120C", "#FFB77D"],
  ["glass", "Glass", "#1A2023", "#86ADC6"],
];
const box = document.querySelector(".rice");
if (box) {
  const now = box.querySelector(".now");
  const current = () => document.documentElement.dataset.rice || "atlas";
  const set = (id) => {
    if (id === "atlas") delete document.documentElement.dataset.rice; else document.documentElement.dataset.rice = id;
    try { id === "atlas" ? localStorage.removeItem("rice") : localStorage.setItem("rice", id); } catch {}
    const r = RICES.find(r => r[0] === id);
    now.textContent = r[1];
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", r[2]);
    box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
  };
  for (const [id, name, bg, ac] of RICES) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.id = id; b.title = name; b.setAttribute("aria-label", `${name} theme`);
    b.style.setProperty("--sw-bg", bg); b.style.setProperty("--sw-ac", ac);
    b.addEventListener("click", () => set(id));
    box.append(b);
  }
  set(RICES.some(r => r[0] === current()) ? current() : "atlas");
}
