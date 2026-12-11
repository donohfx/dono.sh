// A small fake shell on every page: each page "logs in" by typing its opening command and printing itself line by line,
// then the prompt at the bottom takes ls, cd, cat, sudo and friends, with zsh-style "did you mean" corrections (also used
// by the 404 page). clear wipes the screen, whoami (or the page's own command) plays it back, exit logs out to a login
// prompt. Visitors are "guest" until they log in under another name. Without JavaScript the page is plain and static.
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
                  "uname", "sudo", "exit", "logout", "rm", "less", "watch", "login"];
let user = "guest";
try { user = sessionStorage.getItem("sh-user") || "guest"; } catch {}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const here = () => { if (document.querySelector(".nf-cmd")) return null; const seg = location.pathname.split("/").filter(Boolean)[0]; return SITE[seg]?.kind === "dir" ? seg : null; };
const cwdLabel = () => here() ? "~/" + here() : "~";
const escH = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const psHTML = () => `<b>${escH(user)}@dono.sh</b> <span class="sh-cwd">${cwdLabel()}</span> $`;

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
  line.innerHTML = `<span class="sh-ps">${psHTML()}</span> <span class="sh-edit"><input class="sh-in" aria-label="Type a command, or help"
    autocomplete="off" autocapitalize="off" spellcheck="false"><span class="cursor" aria-hidden="true"></span><span class="sh-hint"># type help</span></span>`;
  const out = document.createElement("div"); out.className = "sh-out"; out.setAttribute("aria-live", "polite");
  line.before(out);
  const input = line.querySelector(".sh-in"), psEl = line.querySelector(".sh-ps");
  const main = document.querySelector("main");
  // the page's opening command (first prompt line) and everything it printed, up to the live prompt
  const is404 = !!document.querySelector(".nf-cmd");
  const intro = is404 ? null : main.querySelector(":scope > .prompt:not(.sh-line)");
  const introCmd = intro ? intro.textContent.replace(/^.*?\$\s*/, "").trim() : null;
  const screen = () => [...main.children].filter(el => el !== out && el !== line);
  document.querySelectorAll("main .prompt > b").forEach(b => { if (/@/.test(b.textContent)) b.textContent = `${user}@dono.sh`; });
  let mode = "shell", playing = null;   // mode: shell | login
  const size = () => { input.style.width = input.value.length + "ch"; line.classList.toggle("sh-typed", input.value !== ""); };
  const setVal = v => { input.value = v; size(); };
  input.addEventListener("input", size);
  line.addEventListener("click", () => input.focus());
  // Type anywhere: a printable key outside the prompt goes into it, like a terminal. Digits still switch the top tabs
  // (rice.js) while the prompt is empty; ":" just focuses it.
  addEventListener("keydown", e => {
    if (playing) { if (!e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); playing.skip = true; } return; }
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
  const echo = (cmd, mask) => print(`${psHTML()} ${escH(mask ? "" : cmd)}`, "sh-echo");
  const setPS = () => { psEl.innerHTML = mode === "login" ? "dono.sh login:" : psHTML(); };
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
        "clear           wipe the screen; whoami brings it back",
        "exit            log out (and back in as anyone you like)",
        "history · date · uname · pwd",
        `<span class="sh-dim"># type anywhere · F1-F10 or the bar below · tab completes · ↑ recalls</span>`].join("\n"), "sh-pre");
      case "ls": case "ll": case "dir": return ls(cmd === "ll" ? ["-la", ...args] : args);
      case "cd": return cd(args[0]);
      case "cat": case "less": case "more":
        if (introCmd && line === introCmd) return play(true);
        return cat(args[0]);
      case "watch":
        if (introCmd && line === introCmd) return play(true);
        return args.includes("thebe") ? go("/thebe/") : print("usage: watch [-n seconds] command");
      case "open": case "xdg-open": {
        const e = SITE[(args[0] || "").replace(/\/$/, "")];
        return e ? (e.kind === "dir" ? go(e.url) : window.open(e.url, "_blank", "noopener")) : print(`open: ${escH(arg || "missing operand")}: no such file`);
      }
      case "pwd": return print("/home/dono" + (here() ? "/" + here() : ""));
      case "whoami": case "finger":
        return here() || is404 ? go("/") : play(true);
      case "date": return print(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", dateStyle: "full", timeStyle: "long" }).format(new Date()));
      case "echo": return print(escH(arg));
      case "uname": return print(args.includes("-a") ? "dono.sh 1.0 html css js GitHub-Pages x86_64 Halifax/NS" : "dono.sh");
      case "clear": return clearAll();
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
        return ask(`[sudo] password for ${user}: `, () => {
          print(`${escH(user)} is not in the sudoers file. This incident will be reported.`, "sh-err");
        }, true);
      case "rm":
        if (args.some(a => /^-\w*[rR]/.test(a)) && args.some(a => a === "/" || a === "/*" || a === "~" || a === "*"))
          return print("rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe", "sh-pre sh-err");
        return print(`rm: cannot remove '${escH(args.filter(a => !a.startsWith("-"))[0] || "")}': Read-only file system`);
      case "exit": case "logout":
        print("logout\nConnection to dono.sh closed.", "sh-pre");
        input.disabled = true;
        setTimeout(() => { clearAll(); input.disabled = false; loginPrompt(); input.focus(); }, 900);
        return;
      case "login": return loginPrompt();
      case "vim": case "vi": case "nano": case "emacs": case "nvim":
        return print(`${escH(cmd)}: read-only file system <span class="sh-dim"># the source is on</span> <a href="https://github.com/donohfx/dono.sh">GitHub</a>`);
      default: {
        if (introCmd && line === introCmd) return play(true);   // the page's own opening command plays it back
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
      if (pending) { const p = pending; pending = null; if (mode !== "login") input.type = "text"; p(v); }
      else if (mode === "login") loginPrompt();
      else { echo(v); run(v); }
      line.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Tab") { e.preventDefault(); if (!pending && mode === "shell") complete(); }
    else if (e.key === "ArrowUp" && !pending) { e.preventDefault(); if (hi > 0) setVal(hist[--hi]); }
    else if (e.key === "ArrowDown" && !pending) { e.preventDefault(); hi = Math.min(hist.length, hi + 1); setVal(hist[hi] || ""); }
    else if (e.key === "c" && e.ctrlKey) { e.preventDefault(); if (mode === "login") return; echo(input.value + "^C"); setVal(""); pending = null; input.type = "text"; }
    else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); if (mode === "shell") clearAll(); }
    else if (e.key === "Escape") input.blur();
  });

  // ---- the screen: clear, play back, log in ---------------------------------------------------
  function clearAll() {
    if (playing) playing.skip = true;
    screen().forEach(el => el.classList.add("sh-hide"));
    out.innerHTML = "";
    document.body.classList.add("sh-cleared");
    scrollTo(0, 0);
  }

  // Type the page's opening command, then print the page one block at a time (the banner one row at a time).
  // Any key or click skips to the end. animate=false shows it all at once.
  async function play(animate) {
    clearAll();
    document.body.classList.remove("sh-cleared");
    const job = playing = { skip: !animate || reduced };
    line.classList.add("sh-hide");
    if (intro) {
      intro.classList.remove("sh-hide");
      intro.innerHTML = `${psHTML()} <span class="sh-typed-cmd"></span><span class="cursor" aria-hidden="true"></span>`;
      const t = intro.querySelector(".sh-typed-cmd");
      for (const ch of introCmd) { if (job.skip) break; t.textContent += ch; await sleep(45 + Math.random() * 50); }
      t.textContent = introCmd; intro.querySelector(".cursor")?.remove();
      if (!job.skip) await sleep(250);
    }
    const rest = screen().filter(el => el !== intro);
    const gap = Math.max(25, Math.min(110, 2000 / rest.length));
    for (const el of rest) {
      el.classList.remove("sh-hide");
      if (job.skip) continue;
      if (el.matches("pre.banner")) {   // block letters, one row at a time
        const full = el.innerHTML, rows = full.split("\n");
        for (let i = 1; i <= rows.length && !job.skip; i++) { el.innerHTML = rows.slice(0, i).join("\n"); await sleep(45); }
        el.innerHTML = full;
      } else await sleep(gap);
    }
    line.classList.remove("sh-hide");
    if (playing === job) playing = null;
    setPS();
  }

  function loginPrompt() {
    mode = "login"; setPS(); input.type = "text";
    pending = name => {
      name = (name || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 16);
      print(`dono.sh login: ${escH(name)}`, "sh-echo");
      if (!name) return loginPrompt();
      psEl.textContent = "Password:"; input.type = "password";
      pending = () => {
        print("Password:", "sh-echo"); input.type = "text";
        if (name === "root") { print("Login incorrect", "sh-err"); return setTimeout(loginPrompt, 600); }
        user = name; try { sessionStorage.setItem("sh-user", user); } catch {}
        mode = "shell";
        const when = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Halifax", weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
        print(`Last login: ${escH(when)} on ttys00${1 + Math.floor(Math.random() * 8)}`, "sh-dim");
        setTimeout(() => play(true), 700);
      };
    };
  }

  // ---- bottom bar: a second tmux status line of commands, same on every page. A click types the command and
  // runs it; F1-F10 are the same ten, in order (shown on hover). [label, command]
  const BAR = [["help", "help"], ["ls", "ls"], ["cd ~", "cd ~"], ["cd network", "cd network"], ["cd thebe", "cd thebe"],
               ["./harbour", "./harbour"], ["rice", "rice next"], ["clear", "clear"], ["sudo", "sudo -s"], ["exit", "exit"]];
  const SMALL_HIDE = new Set([6, 8, 9]);
  const PHONE_HIDE = new Set([3, 4, 5]);   // the cd chips: the top tabs already do that on a phone
  function fkey(n) {
    const c = BAR[n - 1]; if (!c || input.disabled || mode === "login") return;
    pending = null; input.type = "text"; setVal("");
    echo(c[1]); run(c[1]);
    line.scrollIntoView({ block: "nearest" });
  }
  const bar = document.querySelector("nav.keys");
  if (bar) {
    bar.classList.add("status");
    bar.innerHTML = `<span class="sess">run</span>` +
      BAR.map(([label], i) => `<button type="button" data-f="${i + 1}" title="F${i + 1}"${SMALL_HIDE.has(i + 1) ? ' class="hide-sm"' : PHONE_HIDE.has(i + 1) ? ' class="hide-xs"' : ""}>${escH(label)}</button>`).join("") +
      `<span class="right">type anywhere</span>`;
    bar.addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) fkey(+b.dataset.f); });
  }
  addEventListener("click", () => { if (playing) playing.skip = true; }, true);
  size();
  // the first visit to a page in a session plays its login; later visits (and reduced motion) just show it
  let seen = false; try { seen = !!sessionStorage.getItem("sh-seen:" + location.pathname); sessionStorage.setItem("sh-seen:" + location.pathname, "1"); } catch {}
  if (intro && !seen && !location.hash) play(true);
  else if (intro) intro.innerHTML = `${psHTML()} ${escH(introCmd)}`;
  document.documentElement.classList.remove("sh-boot");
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
