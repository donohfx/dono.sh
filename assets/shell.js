// A small fake shell in the prompt at the bottom of each page: ls, cd, cat, sudo and friends, plus zsh-style
// "did you mean" corrections (also used by the 404 page). Without JavaScript the prompt stays a plain line.
// The site map below is hand-kept: add a page or app here when one is added to the site.
const SITE = {
  network: { kind: "dir", url: "/network/", desc: "a home network named after the solar system", date: "Dec 10",
             files: { "bodies.md": "#bodies", "jupiter.md": "#jupiter", "pages.md": "#pages", "terra.md": "#terra" } },
  thebe:   { kind: "dir", url: "/thebe/", desc: "live: searching for pulsars on spare cycles", date: "Dec 10",
             files: { "now.log": "#now", "tasks.log": "#tasks", "totals.log": "#totals", "how.md": "#how" } },
  harbour: { kind: "app", url: "https://harbour.dono.sh", desc: "Harbour Watch: live chart of Nova Scotia's waters", date: "Dec  9" },
  "briandonohue.ca": { kind: "link", url: "https://briandonohue.ca", desc: "who I am, work, projects", date: "Dec  9" },
  github:  { kind: "link", url: "https://github.com/donohfx", desc: "code, including Harbour Watch", date: "Dec  9" },
};
const HIDDEN = [".", "..", ".secrets"];
const COMMANDS = ["help", "ls", "cd", "cat", "open", "pwd", "whoami", "date", "echo", "rice", "clear", "history",
                  "uname", "sudo", "exit", "logout", "rm"];

const here = () => { if (document.querySelector(".nf-cmd")) return null; const seg = location.pathname.split("/").filter(Boolean)[0]; return SITE[seg]?.kind === "dir" ? seg : null; };
const cwdLabel = () => here() ? "~/" + here() : "~";
const escH = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Damerau-Levenshtein distance, for zsh-style corrections
function dist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function suggest(word, names) {
  word = word.toLowerCase();
  let best = null, bd = Infinity;
  for (const n of names) { const x = dist(word, n.toLowerCase()); if (x < bd) { bd = x; best = n; } }
  return best && bd > 0 && bd <= (word.length <= 4 ? 1 : 2) ? best : null;
}

// ---- the prompt -------------------------------------------------------------------------
function mountShell() {
  const cursor = [...document.querySelectorAll("main .prompt .cursor")].pop();
  if (!cursor) return;
  let line = cursor.closest(".prompt");
  cursor.remove();
  if (!/\$\s*$/.test(line.textContent.trim())) {   // a pager's "(END)": quit it and give a fresh prompt below
    const p = document.createElement("p"); p.className = "prompt"; line.after(p); line = p;
  }
  line.classList.add("sh-line");
  // the input is sized to its text (the font is monospace) and its own thin caret is hidden: the block cursor follows the text
  line.innerHTML = `<b>dono@terra</b> <span class="sh-cwd">${cwdLabel()}</span> $ <span class="sh-edit"><input class="sh-in" aria-label="Type a command, or help"
    autocomplete="off" autocapitalize="off" spellcheck="false"><span class="cursor" aria-hidden="true"></span><span class="sh-hint">type help</span></span>`;
  const out = document.createElement("div"); out.className = "sh-out"; out.setAttribute("aria-live", "polite");
  line.before(out);
  const input = line.querySelector(".sh-in");
  const size = () => { input.style.width = input.value.length + "ch"; line.classList.toggle("sh-typed", input.value !== ""); };
  const setVal = v => { input.value = v; size(); };
  input.addEventListener("input", size);
  line.addEventListener("click", () => input.focus());
  // Type anywhere: a printable key outside the prompt goes into it, like a terminal. Digits still switch the top tabs
  // (rice.js) while the prompt is empty; ":" just focuses it.
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, textarea, select") || input.disabled) return;
    if (/^F([1-9]|10)$/.test(e.key)) { e.preventDefault(); return fkey(+e.key.slice(1)); }
    if (e.key.length !== 1 || (/[0-9]/.test(e.key) && !input.value)) return;
    e.preventDefault();
    input.focus({ preventScroll: true }); line.scrollIntoView({ block: "nearest" });
    if (e.key !== ":") setVal(input.value + e.key);
  });

  let hist = []; try { hist = JSON.parse(sessionStorage.getItem("sh-hist") || "[]"); } catch {}
  let hi = hist.length, pending = null;   // pending: a question waiting for an answer (sudo password, zsh correction)

  const print = (html, cls = "") => { const p = document.createElement("div"); p.className = "sh-o " + cls; p.innerHTML = html; out.append(p); return p; };
  const echo = (cmd, mask) => print(`<b>dono@terra</b> ${cwdLabel()} $ ${escH(mask ? "" : cmd)}`, "sh-echo");
  const ask = (q, handler, password) => { pending = handler; input.type = password ? "password" : "text"; print(escH(q), "sh-ask"); };
  const go = url => { location.href = url; };
  const linkFor = (name, e) => `<a class="sh-${e.kind}" href="${e.url}"${e.kind !== "dir" ? ' target="_blank" rel="noopener"' : ""}>${escH(name)}${e.kind === "dir" ? "/" : e.kind === "app" ? "*" : ""}</a>`;
  // ls -l as a three-column grid (permissions, name, comment) so long comments wrap instead of scrolling
  const lsRow = (perm, name, note = "") => `<span class="sh-dim">${perm}</span><span>${name}</span><span class="sh-dim">${note ? "# " + escH(note) : ""}</span>`;

  function correct(word, names, yes, no) {
    const s = suggest(word, names);
    if (!s) return false;
    const q = print(`zsh: correct '${escH(word)}' to '${escH(s)}' [nyae]? `, "sh-ask");
    const opt = (k, f) => { const a = document.createElement("a"); a.href = "#"; a.textContent = k; a.className = "sh-yn";
      a.onclick = ev => { ev.preventDefault(); answer(k); }; q.append(a, " "); };
    const answer = k => { pending = null; q.querySelectorAll(".sh-yn").forEach(a => a.replaceWith(a.textContent === k ? `[${k}]` : "")); (k === "y" ? yes : no)(s); };
    ["y", "n"].forEach(k => opt(k));
    pending = v => answer(/^y/i.test(v) ? "y" : "n");
    return true;
  }

  function ls(args) {
    const all = args.some(a => /^-\w*a/.test(a)), target = args.find(a => !a.startsWith("-"));
    const dir = target ? target.replace(/^~\/?|\/$/g, "").replace(/^\.\.\/?/, "") : here() || "";
    if (dir && !SITE[dir]) {
      if (!correct(dir, Object.keys(SITE), s => ls([...args.filter(a => a.startsWith("-")), s]), () => print(`ls: cannot access '${escH(dir)}': No such file or directory`))) {
        print(`ls: cannot access '${escH(dir)}': No such file or directory`);
      }
      return;
    }
    if (dir && SITE[dir].kind !== "dir") { print(linkFor(dir, SITE[dir])); return; }
    const rows = [];
    if (all) rows.push(lsRow("drwxr-xr-x", `<a class="sh-dir" href="${dir ? SITE[dir].url : "/"}">./</a>`), lsRow("drwxr-xr-x", `<a class="sh-dir" href="/">../</a>`));
    if (!dir) {
      if (all) rows.push(lsRow("-r--------", "<span class=\"sh-err\">.secrets</span>", "root only"));
      for (const [n, e] of Object.entries(SITE)) {
        const perm = e.kind === "dir" ? "drwxr-xr-x" : e.kind === "app" ? "-rwxr-xr-x" : "lrwxrwxrwx";
        const name = linkFor(n, e) + (e.kind === "link" && e.url.replace("https://", "") !== n ? ` <span class="sh-dim">-></span> ${escH(e.url.replace("https://", ""))}` : "");
        rows.push(lsRow(perm, name, e.desc));
      }
    } else {
      for (const [f, hash] of Object.entries(SITE[dir].files)) {
        const url = (here() === dir ? "" : SITE[dir].url) + hash;
        rows.push(lsRow("-rw-r--r--", `<a href="${url}">${escH(f)}</a>`));
      }
    }
    print(rows.join(""), "sh-ls");
  }

  function cd(arg) {
    if (!arg || /^(~|\/|~\/|\.\.|\.\.\/)$/.test(arg)) return here() ? go("/") : null;
    if (arg === "-") return history.back();
    if (arg === ".") return;
    const name = arg.replace(/^(~\/|\/|\.\.\/)/, "").replace(/\/$/, "").split("/")[0];
    const e = SITE[name];
    if (e?.kind === "dir") return here() === name ? null : go(e.url);
    if (e) return print(`cd: not a directory: ${escH(arg)}` + (e.kind === "app" ? `  <span class="sh-dim"># try ./${escH(name)}</span>` : ""));
    if (name === ".secrets") return print(`cd: permission denied: .secrets`);
    const no = () => print(`cd: no such file or directory: ${escH(arg)}`);
    if (!correct(name, Object.keys(SITE).filter(n => SITE[n].kind === "dir"), s => go(SITE[s].url), no)) no();
  }

  async function cat(arg) {
    if (!arg) return print("cat: missing file operand");
    const name = arg.replace(/^(~\/|\/|\.\/)/, "").replace(/\/$/, "");
    if (name === ".secrets") return print("cat: .secrets: Permission denied");
    if (name === "thebe" || name === "thebe/now.log") {
      try {
        const d = await (await fetch("https://thebe.dono.sh/api", { cache: "no-cache" })).json();
        const run = (d.tasks || []).filter(t => t.status === "running");
        const prog = run.length ? (run.reduce((a, t) => a + t.done, 0) / run.length * 100).toFixed(1) + "%" : "–";
        const ago = d.received ? Math.round((Date.now() / 1000 - d.received) / 60) : null;
        return print([`status    ${d.suspended ? "paused: " + escH(d.suspended) : d.running ? "computing" : "waiting for work"}`,
                      `tasks     ${d.running ?? 0} of ${d.cores || 4} cores, ${prog} done on average`,
                      `power     ${d.watts != null ? d.watts.toFixed(1) + " W of " + d.cap + " W" : "–"}`,
                      `returned  ${d.jobs_ok ?? "–"} tasks · credit ${Math.round(d.credit || 0).toLocaleString("en-CA")}`,
                      `<span class="sh-dim"># updated ${ago != null ? ago + " min ago" : "never"} · more at </span><a href="/thebe/">~/thebe</a>`].join("\n"), "sh-pre");
      } catch { return print("cat: thebe: Connection timed out"); }
    }
    const e = SITE[name.split("/")[0]];
    if (e?.kind === "dir" && !name.includes("/")) return print(`cat: ${escH(arg)}: Is a directory`);
    if (e?.kind === "dir") {
      const f = name.split("/")[1], hash = e.files[f];
      if (hash) return go((here() === name.split("/")[0] ? "" : e.url) + hash);
    }
    if (here() && SITE[here()].files[name]) return go(SITE[here()].files[name]);
    if (e) return print(`cat: ${escH(arg)}: binary file, try <a href="${e.url}" target="_blank" rel="noopener">${escH(e.url.replace("https://", ""))}</a>`);
    print(`cat: ${escH(arg)}: No such file or directory`);
  }

  function run(raw) {
    const line = raw.trim();
    if (!line) return;
    hist.push(line); hist = hist.slice(-50); hi = hist.length;
    try { sessionStorage.setItem("sh-hist", JSON.stringify(hist)); } catch {}
    const [cmd, ...args] = line.split(/\s+/);
    const arg = args.join(" ");
    if (cmd.startsWith("./") || SITE[cmd]?.kind === "app") {
      const n = cmd.replace("./", ""), e = SITE[n];
      if (e?.kind === "app") { window.open(e.url, "_blank", "noopener"); return print(`starting ${escH(n)}… <span class="sh-dim"># opened in a new tab</span>`); }
      if (e) return print(`zsh: permission denied: ${escH(cmd)}`);
      return print(`zsh: no such file or directory: ${escH(cmd)}`);
    }
    switch (cmd) {
      case "help": return print([
        "ls [-a] [dir]   list what's here (everything is a link)",
        "cd &lt;dir&gt;        go to a page: network, thebe, ~",
        "cat thebe       live numbers from the pulsar search",
        "./harbour       run an app",
        "rice [name]     change the colours",
        "clear · history · whoami · date · uname · exit",
        `<span class="sh-dim"># type anywhere · F1-F10 or the bar below · tab completes · ↑ recalls</span>`].join("\n"), "sh-pre");
      case "ls": case "ll": case "dir": return ls(cmd === "ll" ? ["-la", ...args] : args);
      case "cd": return cd(args[0]);
      case "cat": case "less": case "more": return cat(args[0]);
      case "open": case "xdg-open": {
        const e = SITE[(args[0] || "").replace(/\/$/, "")];
        return e ? (e.kind === "dir" ? go(e.url) : window.open(e.url, "_blank", "noopener")) : print(`open: ${escH(arg || "missing operand")}: no such file`);
      }
      case "pwd": return print("/home/dono" + (here() ? "/" + here() : ""));
      case "whoami": return print(`dono  <span class="sh-dim"># more at</span> <a href="https://briandonohue.ca">briandonohue.ca</a>`);
      case "date": return print(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", dateStyle: "full", timeStyle: "long" }).format(new Date()));
      case "echo": return print(escH(arg));
      case "uname": return print(args.includes("-a") ? "dono.sh 1.0 html css js GitHub-Pages x86_64 Halifax/NS" : "dono.sh");
      case "clear": out.innerHTML = ""; return;
      case "history": return print(hist.map((h, i) => `${String(i + 1).padStart(4)}  ${escH(h)}`).join("\n"), "sh-pre");
      case "rice": {
        if (typeof RICES === "undefined") return print("rice: not available on this page");
        if (!args[0]) return print(RICES.map(r => `${r[0] === (document.documentElement.dataset.rice || "moon") ? "*" : " "} ${r[0].padEnd(7)} ${r[1]}`).join("\n"), "sh-pre");
        if (args[0] === "next") { nextRice(); return print(`rice: ${escH(RICES.find(r => r[0] === (document.documentElement.dataset.rice || "moon"))[1])}`); }
        const r = RICES.find(r => r[0] === args[0].toLowerCase());
        if (r) { setRice(r[0]); return print(`rice: ${escH(r[1])}`); }
        if (!correct(args[0], RICES.map(r => r[0]), s => { setRice(s); print(`rice: ${escH(RICES.find(r => r[0] === s)[1])}`); },
                     () => print(`rice: no such rice: ${escH(args[0])}`))) print(`rice: no such rice: ${escH(args[0])}`);
        return;
      }
      case "sudo": case "su": case "doas":
        if (!args.length && cmd === "sudo") return print("usage: sudo -h | -K | -k | -V\nusage: sudo [-AbEHknPS] [-u user] command");
        return ask("[sudo] password for dono: ", () => {
          print("dono is not in the sudoers file. This incident will be reported.", "sh-err");
        }, true);
      case "rm":
        if (args.some(a => /^-\w*[rR]/.test(a)) && args.some(a => a === "/" || a === "/*" || a === "~" || a === "*"))
          return print("rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe", "sh-pre sh-err");
        return print(`rm: cannot remove '${escH(args.filter(a => !a.startsWith("-"))[0] || "")}': Read-only file system`);
      case "exit": case "logout":
        print("logout\nConnection to dono.sh closed.", "sh-pre");
        input.disabled = true; line.classList.add("sh-closed"); document.body.classList.add("sh-gone");
        return;
      case "vim": case "vi": case "nano": case "emacs": case "nvim":
        return print(`${escH(cmd)}: read-only file system <span class="sh-dim"># the source is on</span> <a href="https://github.com/donohfx/dono.sh">GitHub</a>`);
      default: {
        const nf = () => print(`zsh: command not found: ${escH(cmd)}`);
        if (!correct(cmd, COMMANDS, s => run([s, ...args].join(" ")), nf)) nf();
      }
    }
  }

  function complete() {
    const v = input.value, parts = v.split(/\s+/), last = parts.pop() || "";
    const pool = parts.length ? [...Object.keys(SITE).map(n => n + (SITE[n].kind === "dir" ? "/" : "")), ...(here() ? Object.keys(SITE[here()].files) : [])]
                              : COMMANDS;
    const m = pool.filter(n => n.startsWith(last));
    if (m.length === 1) setVal([...parts, m[0]].join(" ") + (m[0].endsWith("/") ? "" : " "));
    else if (m.length > 1) { echo(v); print(m.join("  ")); }
  }

  input.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      const v = input.value; setVal("");
      if (pending) { const p = pending; pending = null; input.type = "text"; p(v); }
      else { echo(v); run(v); }
      line.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Tab") { e.preventDefault(); if (!pending) complete(); }
    else if (e.key === "ArrowUp" && !pending) { e.preventDefault(); if (hi > 0) setVal(hist[--hi]); }
    else if (e.key === "ArrowDown" && !pending) { e.preventDefault(); hi = Math.min(hist.length, hi + 1); setVal(hist[hi] || ""); }
    else if (e.key === "c" && e.ctrlKey) { e.preventDefault(); echo(input.value + "^C"); setVal(""); pending = null; input.type = "text"; }
    else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); out.innerHTML = ""; }
    else if (e.key === "Escape") input.blur();
  });

  // ---- Midnight Commander bar: F1-F10, same on every page; a click types the command and runs it ----
  const BAR = [["Help", "help"], ["Ls", "ls"], ["Home", "cd ~"], ["Network", "cd network"], ["thebe", "cd thebe"],
               ["Harbour", "./harbour"], ["Rice", "rice next"], ["Clear", "clear"], ["Sudo", "sudo -s"], ["Quit", "exit"]];
  const SMALL_HIDE = new Set([6, 8, 9]);
  function fkey(n) {
    const c = BAR[n - 1]; if (!c || input.disabled) return;
    pending = null; input.type = "text"; setVal("");
    echo(c[1]); run(c[1]);
    line.scrollIntoView({ block: "nearest" });
  }
  const bar = document.querySelector("nav.keys");
  if (bar) {
    bar.innerHTML = BAR.map(([label], i) => `<button type="button" data-f="${i + 1}"${SMALL_HIDE.has(i + 1) ? ' class="hide-sm"' : ""}><kbd>F${i + 1}</kbd><span>${label}</span></button>`).join("");
    bar.addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) fkey(+b.dataset.f); });
  }
  size();
  return { correct, print };
}

// ---- 404: echo the path that was tried, and offer zsh's correction --------------------------
function on404(sh) {
  const nf = document.querySelector(".nf-cmd");
  if (!nf) return;
  let p = location.pathname; try { p = decodeURIComponent(p); } catch {}
  p = p.replace(/^\/+|\/+$/g, "").slice(0, 60);
  if (!p) return;
  document.querySelectorAll(".nf").forEach(e => e.textContent = p);
  const first = p.split("/")[0];
  const dirs = Object.keys(SITE).filter(n => SITE[n].kind === "dir");
  const s = SITE[first]?.kind === "dir" ? first : suggest(first, dirs);
  if (!s) return;
  // zsh asks before running: replace the error with the question; "n" brings the error back
  const err = nf.nextElementSibling;
  err.hidden = true;
  const q = document.createElement("p");
  q.innerHTML = `zsh: correct '${escH(p)}' to '${escH(s)}' [nyae]? <a href="${SITE[s].url}" class="sh-yn">y</a> <a href="#" class="sh-yn" id="nf-no">n</a>`;
  err.before(q);
  q.querySelector("#nf-no").onclick = e => { e.preventDefault(); q.querySelectorAll(".sh-yn").forEach(a => a.replaceWith(a.id ? "[n]" : "")); err.hidden = false; };
}

const sh = mountShell();
on404(sh);
