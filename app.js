// MakerVault Mobile (Stage 12). An installable web app (https) that keeps its own synced copy of the workshop through
// Google Drive, so it works at home or away, and offline. Built from the Stage 10/11 phone pages: the screens are the
// same, but every answer comes from the phone's own copy (store.js), and changes travel as sync notes (engine.js).
// Text from the library is always set with textContent (never as HTML).
"use strict";
(function () {
  const app = document.getElementById("app");
  const state = { hello: null, projects: null, filament: null, choices: null, online: true, projectChip: "all", projectSearch: "", filTile: "all", filSearch: "", lastScan: null };
  const CONFIG = window.MV_CONFIG || {};
  const E = window.MVEngine;
  let store = E.emptyStore();
  const sync = { phase: "idle", message: "", busy: false };

  // ------------------------------------------------------------------ small helpers
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "style") el.setAttribute("style", v);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  const ICON = {
    projects: "M4 5h16v14H4z M4 10h16", check: "M5 12l5 5 9-10", filament: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
    scan: "M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M7 12h10", more: "M5 12h.01 M12 12h.01 M19 12h.01",
    search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14 M20 20l-4-4",
    home: "M4 5h16v14H4z M4 10h16", supplies: "M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10",
    tag: "M6 8a8 8 0 0 1 0 8 M10 6a11 11 0 0 1 0 12 M14 4a14 14 0 0 1 0 16", log: "M6 3h9l4 4v14H6z M9 11h7 M9 15h7 M9 7h3",
    light: "M9 2h6l-1 7h3l-6 13 1-9H8z",
    printer: "M6 9V3h12v6 M4 9h16v8H4z M7 17v4h10v-4 M8 13h8",
    grid: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z", list: "M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01",
  };
  // Bambu Lab spools carry MIFARE Classic tags: Android reports a 4-byte serial number (8 hex digits, "aa:bb:cc:dd").
  // Our own NTAG stickers report 7 bytes. So a 4-byte serial is almost always a Bambu spool.
  function bambuTag(code) { const hex = String(code).replace(/^NFC:/i, "").replace(/[^0-9a-f]/gi, ""); return hex.length === 8; }
  function icon(name, color, width) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", color || "currentColor");
    svg.setAttribute("stroke-width", width || "1.8"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(ns, "path"); p.setAttribute("d", ICON[name]); svg.append(p);
    return svg;
  }
  function hex(v) { return /^#[0-9A-Fa-f]{6}$/.test(v || "") ? v : "#8A8F96"; }
  function swatch(color, cls) { const s = h("span", { class: "sw" + (cls ? " " + cls : "") }); s.style.background = hex(color); return s; }
  let toastTimer = 0;
  function toast(text, bad) {
    document.querySelectorAll(".toast").forEach(t => t.remove());
    const t = h("div", { class: "toast" + (bad ? " bad" : ""), role: "status", text });
    document.body.append(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), bad ? 4500 : 2200);
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  // Stage 14: the supply barcode screens (shared with the home Wi-Fi phone page).
  let supplyScreens = null;
  const SUP = () => supplyScreens || (supplyScreens = window.MVSupplyScreens({ h, api, go, screen, header, tabs, toast, searchBox, plural, render }));

  // Stage 29: To check (check.js). Its answers travel on their own, every 15 seconds while its screens are open.
  let checkScreens = null, checkBusy = false, checkAgain = false;
  const CHECK = () => checkScreens || (checkScreens = window.MVCheckScreens({ h, go, screen, header, tabs, toast, swatch, sheet, searchBox, plural, saveNow,
    store: () => store, filaments: async () => (await loadFilament(true)).filaments, syncNow: () => checkSync(), signedOut: () => sync.phase === "signin" }));
  const onCheck = () => /^#\/check(\/|$)/.test(location.hash);
  async function checkSync() {
    if (!store.state.deviceId || store.state.removed || !navigator.onLine) return;
    if (checkBusy) { checkAgain = true; return; }
    checkBusy = true;
    const before = window.MVCheck.view(store).count;
    try {
      if (await Drive.ready(false)) await window.MVCheck.sync(store, Drive.cloud, store.state.folderId, saveNow);
      else setSync("signin");
    } catch (e) {
      if (e && e.signIn) setSync("signin", e.message);
      console.log("To check", e && e.message);
    } finally { checkBusy = false; }
    if (onCheck() || /^(#\/(home)?)?$/.test(location.hash) && window.MVCheck.view(store).count !== before) await redraw();
    if (checkAgain) { checkAgain = false; setTimeout(checkSync, 500); }
  }
  // The same screen again with what's new, without closing a list that's open or jumping to the top.
  async function redraw() {
    if (document.querySelector(".sheet-back")) return;
    const y = window.scrollY;
    await render();
    window.scrollTo(0, y);
  }

  class ApiError extends Error { constructor(status, message, data) { super(message); this.status = status; this.data = data; } }
  let localApi = null;
  // The same questions the laptop's phone page asked, answered from this phone's own copy (store.js).
  async function api(path, body) {
    try { return await localApi(path, body); }
    catch (e) { if (e instanceof window.MVStore.ApiError) throw new ApiError(e.status, e.message, e.data); throw e; }
  }
  function pill() {
    const n = store.outbox.length;
    switch (sync.phase) {
      case "syncing": return { cls: " busy", text: "Syncing…", label: "Syncing with Google Drive" };
      case "offline": return { cls: " off", text: "Offline" + (n ? " · " + n + " waiting" : ""), label: "Offline. Changes wait on this phone." };
      case "signin": return { cls: " off", text: "Tap to sync", label: "Sign in to Google to sync" };
      case "error": return { cls: " off", text: "Sync problem", label: "Sync problem: " + sync.message };
      case "synced": return { cls: "", text: "Synced", label: "Synced. Tap to sync now." };
      default: return { cls: " busy", text: "Sync", label: "Tap to sync now" };
    }
  }
  function updatePills() { const p = pill(); document.querySelectorAll(".conn").forEach(c => { c.className = "conn" + p.cls; c.lastChild.textContent = p.text; c.setAttribute("aria-label", p.label); }); }
  function conn() {
    const p = pill();
    return h("button", { class: "conn" + p.cls, "aria-label": p.label, onclick: () => { if (sync.phase === "error") toast(sync.message, true); runSync(true); } }, h("i"), p.text);
  }
  function header(title, sub, opts) {
    opts = opts || {};
    return h("header", { class: "top" },
      opts.back ? h("button", { class: "back", "aria-label": "Back", onclick: () => history.length > 1 ? history.back() : go(opts.back) }, "‹") : null,
      // Stage 18: the Home screen shows the MCP badge and "Maker Control Panel" (blue "Control Panel").
      opts.brand ? h("img", { class: "brandmark", src: "icon-192.png", alt: "", width: "36", height: "36" }) : null,
      h("div", { class: "titles" }, opts.brand ? h("h1", null, "Maker ", h("span", { class: "brandblue", text: "Control Panel" })) : h("h1", { text: title }), sub ? h("div", { class: "sub", text: sub }) : null),
      opts.right === undefined ? conn() : opts.right);
  }
  function tabs(active) {
    const fresh = hash => { state.projects = null; state.filament = null; go(hash); };
    const item = (name, label, hash) => {
      if (name === "scan") return h("button", { class: "scan" + (active === name ? " on" : ""), "aria-label": "Scan", onclick: () => fresh(hash) }, h("span", null, icon("scan", "#FFFFFF", "2")));
      return h("button", { class: active === name ? "on" : "", onclick: () => fresh(hash), "aria-current": active === name ? "page" : null }, icon(name), label);
    };
    return h("nav", { class: "tabs", "aria-label": "Sections" }, h("div", { class: "in" },
      item("home", "Home", "#/home"), item("filament", "Filament", "#/filament"), item("scan", "Scan", "#/scan"), item("supplies", "Supplies", "#/supplies"), item("more", "More", "#/more")));
  }
  function screen(...parts) { app.replaceChildren(...parts.filter(Boolean)); window.scrollTo(0, 0); }
  function searchBox(placeholder, value, onInput) {
    const input = h("input", { type: "search", placeholder, "aria-label": placeholder, value, autocomplete: "off", enterkeyhint: "search" });
    input.addEventListener("input", () => onInput(input.value));
    return h("label", { class: "search" }, icon("search", "#9AA4B2", "2"), input);
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function errorScreen(title, e, back) {
    screen(header(title, "", { back }), h("main", null, h("div", { class: "note warn", text: e.message }),
      h("button", { class: "btn primary wide", onclick: () => render() }, "Try again")), tabs(""));
  }

  // ------------------------------------------------------------------ projects
  async function loadProjects(force) { if (!state.projects || force) state.projects = await api("/api/projects"); return state.projects; }
  function picture(fileId, cls, fallback) {
    const box = h("div", { class: cls });
    if (fileId) {
      const img = h("img", { alt: "", loading: "lazy", decoding: "async", src: "/api/thumb/" + fileId });
      img.addEventListener("error", () => { img.remove(); box.append(h("div", { class: "ph", text: fallback })); });
      box.append(img);
    } else box.append(h("div", { class: "ph", text: fallback }));
    return box;
  }
  async function projectsScreen() {
    const data = await loadProjects();
    const list = h("div", { class: "grid" });
    const chipRow = h("div", { class: "chips", role: "group", "aria-label": "Filter" });
    const chips = [["all", "All"], ["fav", "Favorites"], ["notmade", "Not made yet"]].concat(data.groups.map(g => ["g:" + g.id, g.name]));
    function drawChips() {
      chipRow.replaceChildren(...chips.map(([key, label]) => h("button", { class: "chip" + (state.projectChip === key ? " on" : ""), "aria-pressed": String(state.projectChip === key), onclick: () => { state.projectChip = key; drawChips(); draw(); } }, label)));
    }
    function draw() {
      const words = state.projectSearch.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = data.projects.filter(p => {
        if (state.projectChip === "fav" && !p.favorite) return false;
        if (state.projectChip === "notmade" && !p.notMade) return false;
        if (state.projectChip.startsWith("g:") && !p.groups.includes(state.projectChip.slice(2))) return false;
        const hay = (p.name + " " + p.kind + " " + p.status + " " + p.tags.join(" ") + " " + p.words).toLowerCase();
        return words.every(w => hay.includes(w));
      });
      list.replaceChildren(...shown.map(p => {
        const pic = picture(p.cover, "pic", "Pictures on the computers");
        if (p.favorite) pic.append(h("span", { class: "star", "aria-label": "Favorite", text: "★" }));
        return h("button", { class: "pcard", onclick: () => go("#/project/" + p.id) }, pic,
          h("div", { class: "t" }, h("div", { class: "n", text: p.name }), h("div", { class: "s", text: [p.kind, p.status].filter(Boolean).join(" · ") })));
      }));
      if (!shown.length) list.replaceChildren(h("div", { class: "muted", style: "grid-column: 1 / -1; padding: 20px 0", text: data.projects.length ? "Nothing matches. Clear the search or pick All." : "No projects yet. Add them on the laptop." }));
    }
    drawChips(); draw();
    screen(header("Projects", plural(data.projects.length, "project"), { back: "#/home" }),
      h("main", null, searchBox("Search projects and files", state.projectSearch, v => { state.projectSearch = v; draw(); }), chipRow, list), tabs("home"));
  }
  async function projectScreen(id) {
    const p = await api("/api/projects/" + id);
    const files = h("div", { class: "files" }, p.files.map(f => h("div", { class: "file" },
      f.picture ? picture(f.id, "fi", "") : h("div", { class: "fi", text: (f.name.split(".").pop() || "").toUpperCase().slice(0, 4) }),
      h("div", { class: "m" }, h("div", { class: "n", text: f.name }), h("div", { class: "s", text: [f.role, f.folder, f.missing ? "missing right now" : ""].filter(Boolean).join(" · ") })))));
    screen(header(p.name, [p.kinds.join(", "), p.status].filter(Boolean).join(" · "), { back: "#/projects" }),
      h("main", null,
        picture(p.cover, "big", p.files.length ? "No picture yet. It appears after the laptop has shown this project." : "Pictures show on the computers"),
        p.tags.length || p.groups.length ? h("div", { class: "tags" }, p.groups.map(g => h("span", { class: "tag", text: "▦ " + g })), p.tags.map(t => h("span", { class: "tag", text: t }))) : null,
        p.notes ? h("div", { class: "box" }, h("h2", { text: "Notes" }), h("div", { style: "white-space: pre-wrap", text: p.notes })) : null,
        p.designer || p.source ? h("div", { class: "note", text: [p.designer && "Designer: " + p.designer, p.source && "Source: " + p.source].filter(Boolean).join(" · ") }) : null,
        h("div", { class: "note", text: "Linked files and pictures show on the computers (they open the files from Google Drive)." }), files), tabs("more"));
  }

  // ------------------------------------------------------------------ filament
  async function loadFilament(force) { if (!state.filament || force) state.filament = await api("/api/filament"); return state.filament; }
  function amountText(f) {
    if (!f.open.length) return f.unopened ? "×" + f.unopened : "none";
    return f.open.slice(0, 2).map(r => gText(r.grams)).join(" · ") + (f.open.length > 2 ? " …" : "");
  }
  // Stage 19: amounts left are grams ("950 g"), like the computers.
  function gText(g) { return g === null || g === undefined ? "?" : g > 0 && g < 0.5 ? "<1 g" : Math.round(g).toLocaleString() + " g"; }
  function rollsText(f) {
    const parts = [f.material];
    if (f.unopened) parts.push(f.unopened + " unopened");
    if (f.open.length) parts.push(f.open.length + " open");
    if (!f.unopened && !f.open.length) parts.push("no rolls");
    return parts.join(" · ");
  }
  function replaceFilament(f) {
    if (!state.filament) return;
    const i = state.filament.filaments.findIndex(x => x.id === f.id);
    if (i >= 0) state.filament.filaments[i] = f; else state.filament.filaments.push(f);
    state.filament.counts = null; // recount next time
  }
  function counts(list) {
    return {
      rolls: list.reduce((a, f) => a + f.total, 0), unopened: list.reduce((a, f) => a + f.unopened, 0),
      open: list.reduce((a, f) => a + f.open.length, 0), low: list.filter(f => f.low).length, confirm: list.filter(f => f.confirm).length,
      out: list.filter(f => f.out).length,
    };
  }
  function matches(f, words) {
    const hay = (f.material + " " + f.brand + " " + f.colour + " " + f.notes + " " + f.diameter).toLowerCase();
    return words.every(w => hay.includes(w));
  }
  async function filamentScreen() {
    const data = await loadFilament();
    const c = counts(data.filaments);
    const tileBox = h("div", { class: "tiles" });
    const list = h("div", { class: "rows" });
    const defs = [["all", "All rolls", c.rolls, ""], ["low", "Running low", c.low, "warn"], ["confirm", "To confirm", c.confirm, "info"], ["unopened", "Unopened", c.unopened, ""], ["open", "Open rolls", c.open, ""], ["out", "Out of stock", c.out, ""]];
    function drawTiles() {
      tileBox.replaceChildren(...defs.map(([key, label, value, cls]) => h("button", {
        class: "tile " + cls + (state.filTile === key ? " on" : ""), "aria-pressed": String(state.filTile === key),
        onclick: () => { state.filTile = state.filTile === key ? "all" : key; drawTiles(); draw(); },
      }, h("div", { class: "l", text: label }), h("div", { class: "v", text: String(value) }))));
      if (defs.length % 2) tileBox.lastChild.style.gridColumn = "1 / -1";
    }
    function draw() {
      const words = state.filSearch.toLowerCase().split(/\s+/).filter(Boolean);
      const t = state.filTile;
      const shown = data.filaments.filter(f =>
        (t === "all" || (t === "low" && f.low) || (t === "confirm" && f.confirm) || (t === "unopened" && f.unopened > 0) || (t === "open" && f.open.length > 0) || (t === "out" && f.out)) && matches(f, words));
      list.replaceChildren(...shown.map(f => {
        // Like the laptop: the Unopened tile counts only unopened rolls, the Open rolls tile only open ones.
        let sub = rollsText(f), amt = amountText(f);
        if (t === "unopened") { sub = f.material + " · " + f.unopened + " unopened"; amt = "×" + f.unopened; }
        if (t === "open") sub = f.material + " · " + f.open.length + " open";
        // Stage 17 (board 2): out of stock filaments keep their info; "+ Add a roll" brings one back.
        if (t === "out") return h("div", { class: "frow" }, swatch(f.hex), h("button", { class: "mid linkish", onclick: () => go("#/filament/" + f.id) }, h("span", { class: "n", text: star(f) + f.name }), h("span", { class: "s", text: f.material + " · no rolls" })),
          h("button", { class: "btn small", style: "flex:0 0 auto", onclick: async () => { const nf = await change(f.id, "/unopened", { delta: 1 }); if (nf) { toast("Added a roll of " + f.name); state.filament = null; render(); await offerTags(nf, null, () => render()); } } }, "+ Add a roll"));
        return h("button", { class: "frow" + (f.low ? " low" : ""), onclick: () => go("#/filament/" + f.id) }, swatch(f.hex),
          h("span", { class: "mid" }, h("span", { class: "n", text: star(f) + f.name }), h("span", { class: "s", text: sub })), h("span", { class: "amt", text: amt }));
      }));
      if (!shown.length) list.replaceChildren(h("div", { class: "muted", style: "padding: 20px 0", text: data.filaments.length ? "Nothing matches. Clear the search, or tap the highlighted tile again." : "No filament yet. Tap Add, or import your list on the laptop." }));
    }
    drawTiles(); draw();
    const add = h("button", { class: "link", onclick: () => go("#/add") }, "+ Add");
    screen(header("Filament", c.unopened + " unopened · " + c.open + " open", { right: h("div", { style: "display:flex;align-items:center;gap:8px" }, add, conn()) }),
      h("main", null, tileBox, searchBox("Search brand, colour…", state.filSearch, v => { state.filSearch = v; draw(); }), list), tabs("filament"));
  }

  // Stage 16 (Mike: "up/down arrows everywhere"): ▼ and ▲ either side of a whole-number box. It stays a box you can type
  // in; the keyboard's ↑ ↓ step it too; never outside min–max.
  function arrows(input, min, max, step = 1) {
    const bump = d => {
      const n = parseInt(input.value, 10);
      input.value = String(Math.min(max, Math.max(min, (isNaN(n) ? (d > 0 ? min - d : min) : n) + d)));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    input.addEventListener("keydown", e => { if (e.key === "ArrowUp") { bump(step); e.preventDefault(); } else if (e.key === "ArrowDown") { bump(-step); e.preventDefault(); } });
    const label = input.getAttribute("aria-label") || "number";
    return h("span", { class: "numarrows" },
      h("button", { type: "button", class: "sq", "aria-label": "Less: " + label, onclick: () => bump(-step) }, "▼"), input,
      h("button", { type: "button", class: "sq", "aria-label": "More: " + label, onclick: () => bump(step) }, "▲"));
  }

  // Stage 19: a grams box with ▼/▲ (10 g) and quick picks, for a roll that isn't saved yet (adding a filament).
  function gramsPick(title, current, onPick) {
    const input = h("input", { class: "text", inputmode: "decimal", maxlength: "7", value: current === null || current === undefined ? "" : String(current), "aria-label": "Grams left" });
    const close = () => back.remove();
    const pick = v => { if (!(v >= 0 && v <= 20000)) { toast("Type the grams left, 0 to 20,000.", true); return; } close(); onPick(Math.round(v * 10) / 10); };
    const back = h("div", { class: "sheet-back", onclick: e => { if (e.target === back) close(); } },
      h("div", { class: "sheet", role: "dialog", "aria-label": title },
        h("h3", { text: title }), arrows(input, 0, 20000, 10),
        h("div", { class: "quick" }, [1000, 750, 500, 250, 100].map(v => h("button", { onclick: () => pick(v) }, gText(v)))),
        h("div", { class: "btns" }, h("button", { class: "btn ghost", onclick: close }, "Cancel"), h("button", { class: "btn primary", onclick: () => pick(parseFloat(input.value)) }, "Save"))));
    input.addEventListener("keydown", e => { if (e.key === "Enter") pick(parseFloat(input.value)); });
    document.body.append(back);
    setTimeout(() => input.focus(), 50);
  }
  // Stage 19 (Mike picked design B): how much is left in grams: type it (▼/▲ 10 g), a quick pick, or Weigh it
  // (what the scale says − the empty spool, which is remembered for this filament). done(newFilament) after saving.
  function gramsSheet(f, roll, done) {
    const cur = roll ? roll.grams : null;
    const input = h("input", { class: "text", inputmode: "decimal", maxlength: "7", value: cur === null || cur === undefined ? "" : String(Math.round(cur)), "aria-label": "Grams left" });
    const scale = h("input", { class: "text", inputmode: "decimal", maxlength: "6", placeholder: "Scale reads", "aria-label": "What the scale says, in grams" });
    const spool = h("input", { class: "text", inputmode: "decimal", maxlength: "5", value: f.spool ? String(f.spool) : "", placeholder: "Empty spool", "aria-label": "What an empty spool weighs, in grams" });
    const result = h("div", { class: "muted small", style: "margin-top:6px" });
    const calc = () => {
      const a = parseFloat(scale.value), b = parseFloat(spool.value);
      result.textContent = a >= 0 && b >= 1 ? "= " + gText(Math.max(0, a - b)) + " left" : f.spool ? "Put the roll on the scale and type what it says." : "Weigh an empty spool once: it's remembered for this filament.";
    };
    scale.addEventListener("input", calc); spool.addEventListener("input", calc); calc();
    const close = () => back.remove();
    const save = body => change(f.id, "/roll/" + roll.id, body, nf => { close(); if (done) done(nf); });
    const pick = v => { if (!(v >= 0 && v <= 20000)) { toast("Type the grams left, 0 to 20,000.", true); return; } save({ grams: Math.round(v * 10) / 10 }); };
    const weigh = () => {
      const a = parseFloat(scale.value), b = parseFloat(spool.value);
      if (!(a >= 0)) { toast("Type what the scale says.", true); return; }
      if (!(b >= 1 && b <= 5000)) { toast("Type what an empty spool weighs.", true); return; }
      save({ scale: a, spool: b });
    };
    const quick = [...new Set([f.full || 1000, 500, 250, 100, 50, 0])];
    const back = h("div", { class: "sheet-back", onclick: e => { if (e.target === back) close(); } },
      h("div", { class: "sheet", role: "dialog", "aria-label": "Grams left" },
        h("h3", { text: "How much is left on this roll?" }), arrows(input, 0, 20000, 10),
        h("div", { class: "muted small", style: "margin-top:6px", text: "Grams · full roll " + gText(f.full || 1000) }),
        h("div", { class: "quick" }, quick.map(v => h("button", { onclick: () => pick(v) }, gText(v)))),
        h("div", { class: "btns" }, h("button", { class: "btn ghost", onclick: close }, "Cancel"), h("button", { class: "btn primary", onclick: () => pick(parseFloat(input.value)) }, "Save")),
        h("h3", { text: "Weigh it", style: "margin-top:16px" }),
        h("div", { class: "weigh" }, scale, h("span", { class: "muted", text: "−" }), spool), result,
        h("div", { class: "btns", style: "margin-top:10px" }, h("button", { class: "btn wide", onclick: weigh }, "Use the scale"))));
    input.addEventListener("keydown", e => { if (e.key === "Enter") pick(parseFloat(input.value)); });
    document.body.append(back);
    setTimeout(() => input.focus(), 50);
  }
  async function change(id, path, body, done) {
    try {
      const r = await api("/api/filament/" + id + path, body || {});
      replaceFilament(r.filament);
      if (done) done(r.filament);
      return r.filament;
    } catch (e) { if (e.status !== 401) toast(e.message, true); return null; }
  }
  function rollControls(f, roll, i, redraw) {
    const p = roll.percent;
    const tagText = [...new Set((f.tags || []).filter(t => t.roll === roll.id).map(t => t.set ? "set #" + t.set.number : t.kind === "rfid" ? "RFID tag" : "NFC tag"))].join(" · ");
    const g = roll.grams;
    const bar = h("span", { class: "bar" + (g !== null && g !== undefined && g <= 100 ? " low" : "") }, h("b"));
    bar.firstChild.style.width = (p || 0) + "%";
    const emptied = nf => { redraw(nf); const now = nf.open.find(r => r.id === roll.id); if (now && now.grams === 0) emptyFlow(nf, now, r => { if (r) redraw(r.filament); }); };
    return h("div", { class: "roll" },
      h("div", { class: "barline" }, bar, h("span", { class: "pct", text: gText(g) })),
      tagText ? h("div", { class: "muted small", style: "margin:-2px 0 6px", text: "Tags: " + tagText }) : null,
      h("div", { class: "btns" },
        h("button", { class: "btn", disabled: g === null || g === 0, "aria-label": "Roll " + (i + 1) + ": 10 grams less", onclick: () => change(f.id, "/roll/" + roll.id, { deltaGrams: -10 }, emptied) }, "−10 g"),
        h("button", { class: "btn", "aria-label": "Roll " + (i + 1) + ": type or weigh the grams left", onclick: () => gramsSheet(f, roll, emptied) }, "Grams…"),
        h("button", { class: "btn", "aria-label": "Roll " + (i + 1) + ": used up", onclick: () => emptyFlow(f, roll, r => { if (r) redraw(r.filament); }) }, "Used up")));
  }
  async function filamentDetail(id) {
    const data = await api("/api/filament/" + id);
    let f = data.filament;
    replaceFilament(f);
    const body = h("main");
    function draw(next) {
      if (next) f = next;
      const ring = h("div", { class: "ring" }, h("div", { class: "hole" }));
      ring.style.background = hex(f.hex);
      const notes = h("textarea", { class: "text", maxlength: "2000", "aria-label": "Notes" });
      notes.value = f.notes;
      notes.addEventListener("change", () => change(f.id, "/notes", { notes: notes.value }, x => { f = x; toast("Notes saved"); }));
      const tagRows = (f.tags || []).map(t => h("div", { class: "lrow" }, t.set ? h("span", { class: "setbadge", text: String(t.set.number) }) : icon("tag", "#8CC4FF"),
        h("span", { class: "mid" }, h("span", { class: "n", text: t.set ? "Set #" + t.set.number + " · " + t.code.replace(/^NFC:/, "") : (t.kind === "rfid" ? "RFID tag " : "NFC tag ") + t.code.replace(/^NFC:/, "") }),
          h("span", { class: "s", text: t.roll ? "On open roll " + (f.open.findIndex(r => r.id === t.roll) + 1) : "On an unopened roll" })),
        h("button", { class: "btn small", style: "flex:0 0 auto", onclick: () => go("#/learn/" + encodeURIComponent(t.code) + "/move") }, "Re-teach")));
      body.replaceChildren(
        h("div", { class: "spool" }, ring),
        h("div", { class: "btns", style: "margin:-6px 0 12px" },
          h("button", { class: "btn ghost", onclick: () => colourSheet({ material: f.material, brand: f.brand, colour: f.colour, hex: f.hex }, async c => { try { const r = await api("/api/filament/" + f.id + "/colour", { colour: c.name, hex: c.hex }); replaceFilament(r.filament); draw(r.filament); toast("Colour saved"); } catch (e) { toast(e.message, true); } }) }, "Change colour"),
          h("button", { class: "btn ghost", "aria-pressed": String(!!f.favourite), onclick: async () => { try { const r = await api("/api/filament/" + f.id + "/favourite", { on: !f.favourite }); replaceFilament(r.filament); draw(r.filament); toast(r.filament.favourite ? "Favourite: shows first when loading a printer or logging" : "Not a favourite any more"); } catch (e) { toast(e.message, true); } } }, f.favourite ? "★ Favourite" : "☆ Make favourite")),
        h("div", { class: "box stepper" }, h("span", { class: "l", text: "Unopened" }),
          h("button", { class: "sq", "aria-label": "One less unopened roll", disabled: f.unopened === 0, onclick: () => change(f.id, "/unopened", { delta: -1 }, draw) }, "−"),
          h("span", { class: "num", text: String(f.unopened) }),
          h("button", { class: "sq", "aria-label": "One more unopened roll", onclick: () => change(f.id, "/unopened", { delta: 1 }, draw) }, "+")),
        h("div", { class: "box" }, h("h2", { text: f.open.length ? "Open rolls" : "No open rolls" }),
          f.open.map((r, i) => rollControls(f, r, i, draw)),
          h("button", { class: "btn primary wide", onclick: () => change(f.id, "/open-new", {}, x => { draw(x); toast(f.unopened > 0 ? "Opened a new roll" : "Added an open roll"); const nr = x.open[x.open.length - 1]; if (nr && !(x.tags || []).some(t => t.roll === nr.id)) offerTags(x, nr.id, async () => draw((await api("/api/filament/" + f.id)).filament)); }) }, f.unopened > 0 ? "Open a new roll" : "Add an open roll")),
        h("div", { class: "box" }, h("h2", { text: "Spool tags" }), tagRows.length ? h("div", null, tagRows) : h("div", { class: "muted small", text: "No tags on these rolls yet." }),
          f.open.length || f.unopened ? h("button", { class: "btn wide", style: "margin-top:8px", onclick: () => rollPick(f, rid => offerTags(f, rid, async () => draw((await api("/api/filament/" + f.id)).filament))) }, "Tag a roll…") : null),
        h("label", { class: "field" }, h("span", { text: "Notes" }), notes),
        h("div", { class: "btns" },
          h("button", { class: "btn ghost", onclick: () => go("#/filament/" + f.id + "/label") }, "QR label"),
          h("button", { class: "btn ghost", onclick: () => go("#/filament/" + f.id + "/barcodes") }, "Barcodes & tags (" + data.barcodes.length + ")"),
          h("button", { class: "btn ghost", onclick: () => go("#/filament/" + f.id + "/nfc") }, "NFC tag")),
        h("div", { class: "note small", style: "margin-top:14px", text: "To change the name, brand or colour, use Edit on the laptop." }));
    }
    draw();
    screen(header(f.name, f.material + " · " + f.diameter + " mm", { back: "#/filament" }), body, tabs("filament"));
  }
  async function barcodesScreen(id) {
    const data = await api("/api/filament/" + id);
    const f = data.filament;
    const list = h("div", { class: "rows" }, data.barcodes.map(code => h("div", { class: "frow" },
      h("span", { class: "mid" }, h("span", { class: "n", text: /^NFC:/.test(code) ? (bambuTag(code) ? "Bambu spool tag " : "NFC tag ") + code.slice(4) : code })),
      h("button", { class: "btn danger", style: "flex:0 0 auto", onclick: async () => {
        if (!confirm(/^NFC:/.test(code) ? "Forget this NFC tag? The filament stays in your list. Tap the tag again to put it on another roll." : "Forget this barcode? The filament stays in your list.")) return;
        try { await api("/api/barcode/forget", { code }); render(); } catch (e) { toast(e.message, true); }
      } }, "Forget"))));
    screen(header("Barcodes & tags", f.name, { back: "#/filament/" + id }), h("main", null,
      h("div", { class: "note", text: "Barcodes and NFC tags you taught Maker Control Panel for this filament. Forget one to reuse it: tap or scan it again and pick a different roll." }),
      data.barcodes.length ? list : h("div", { class: "muted", text: "None yet. Scan a box's barcode to add one." }),
      h("button", { class: "btn primary wide", style: "margin-top:14px", onclick: () => go("#/scan") }, "Scan a barcode")), tabs("filament"));
  }
  async function labelScreen(id) {
    const data = await api("/api/filament/" + id);
    const label = localLabel("MVF1:" + id);
    const f = data.filament;
    const canvas = drawLabel(f, label);
    const save = h("a", { class: "btn primary wide", style: "display:flex;align-items:center;justify-content:center;text-decoration:none", download: "Maker Control Panel label - " + f.name.replace(/[^\w \-]+/g, "") + ".png", href: canvas.toDataURL("image/png") }, "Save picture");
    screen(header("QR label", f.name, { back: "#/filament/" + id }), h("main", null, canvas,
      h("div", { class: "note", text: "Stick this on the spool or its box. Scanning it opens this filament. Save the picture for a label-printer app, or print sheets of labels from the laptop (Filament › Print labels)." }),
      save), tabs("filament"));
  }
  // The QR code is made here on the phone (ZXing), the same code the laptop prints.
  function localLabel(text) {
    const Z = window.ZXing;
    if (!Z || !Z.QRCodeEncoder) throw new Error("The QR maker didn't load. Reload the page, or print labels on the laptop.");
    const m = Z.QRCodeEncoder.encode(text, Z.QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
    const size = m.getWidth();
    let modules = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) modules += m.get(x, y) === 1 ? "1" : "0";
    return { code: text, size, modules };
  }
  function drawLabel(f, label) {
    const W = 840, H = 420, pad = 30, size = label.size, cell = Math.floor((H - pad * 2) / (size + 8)), qr = cell * (size + 8);
    const c = h("canvas", { class: "label", width: String(W), height: String(H), "aria-label": "Label for " + f.name, role: "img" });
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#000";
    const ox = pad + cell * 4, oy = (H - qr) / 2 + cell * 4;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (label.modules[y * size + x] === "1") g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    const tx = pad + qr + 24, maxW = W - tx - pad;
    const fit = (text, px, weight) => { let s = px; do { g.font = weight + " " + s + "px system-ui, sans-serif"; s -= 2; } while (g.measureText(text).width > maxW && s > 14); };
    g.fillStyle = "#000"; fit(f.colour, 56, "700"); g.fillText(f.colour, tx, 150);
    g.fillStyle = "#222"; fit(f.brand || " ", 38, "500"); g.fillText(f.brand || "", tx, 210);
    fit(f.material + " · " + f.diameter + " mm", 34, "400"); g.fillText(f.material + " · " + f.diameter + " mm", tx, 262);
    g.fillStyle = "#777"; g.font = "400 22px system-ui, sans-serif"; g.fillText("Maker Control Panel", tx, 330);
    const dot = new Path2D(); dot.arc(tx + maxW - 30, 320, 22, 0, Math.PI * 2);
    g.fillStyle = hex(f.hex); g.fill(dot); g.strokeStyle = "#999"; g.lineWidth = 2; g.stroke(dot);
    return c;
  }

  async function loadChoices() { if (!state.choices) state.choices = await api("/api/choices"); return state.choices; }
  async function addScreen(barcode) {
    const ch = await loadChoices();
    let diameter = "1.75";
    const list = (id, items) => h("datalist", { id }, items.map(v => h("option", { value: v })));
    const material = h("input", { class: "text", list: "mv-materials", autocomplete: "off", "aria-label": "Material", placeholder: "PLA, PETG…" });
    const brand = h("input", { class: "text", list: "mv-brands", autocomplete: "off", "aria-label": "Brand", placeholder: "Brand" });
    const colour = h("input", { class: "text", list: "mv-colours", autocomplete: "off", "aria-label": "Colour", placeholder: "Colour name" });
    // Stage 17 note 1 (board 1): the swatch is a button that opens the colour picker; typing a name guesses its colour
    // (Bambu's own colours included, so Rosewood isn't grey any more).
    let pickedHex = null;
    const preview = swatch("#8A8F96");
    const guessNow = () => { const own = window.MVStore.brandFind(brand.value.trim(), material.value.trim(), colour.value.trim()); if (own) return own.hex; const known = ch.colours.find(c => c.name.toLowerCase() === colour.value.trim().toLowerCase()); return known && !/bambu/i.test(brand.value) ? known.hex : window.MVStore.colourFor(colour.value.trim(), material.value.trim(), brand.value.trim()); };
    const showSwatch = () => { preview.style.background = hex(pickedHex || guessNow()); };
    colour.addEventListener("input", () => { pickedHex = null; showSwatch(); });
    material.addEventListener("input", showSwatch); brand.addEventListener("input", showSwatch);
    const pickColour = h("button", { class: "btn small", style: "flex:0 0 auto", "aria-label": "Pick the colour", onclick: () => colourSheet({ material: material.value.trim(), brand: brand.value.trim(), colour: colour.value.trim(), hex: pickedHex || guessNow(), onMaterial: m => { material.value = m; } }, c => { colour.value = c.name; pickedHex = c.hex; showSwatch(); }) }, "Pick");
    let count = 1;
    const num = h("span", { class: "num", text: "1" });
    const step = d => { count = Math.max(0, Math.min(9999, count + d)); num.textContent = String(count); };
    const isOpen = h("input", { type: "checkbox" });
    let openGrams = 1000;
    const pctButton = h("button", { class: "btn hidden", onclick: () => gramsPick("How much is left on the open roll?", openGrams, v => { openGrams = v; pctButton.textContent = "Open roll: " + gText(v) + " left"; }) }, "Open roll: 1,000 g left");
    isOpen.addEventListener("change", () => pctButton.classList.toggle("hidden", !isOpen.checked));
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Diameter" });
    const drawSeg = () => seg.replaceChildren(...ch.diameters.map(d => h("button", { class: d === diameter ? "on" : "", "aria-pressed": String(d === diameter), onclick: () => { diameter = d; drawSeg(); } }, d + " mm")));
    drawSeg();
    const save = h("button", { class: "btn primary wide" }, "Save filament");
    save.addEventListener("click", async () => {
      const body = { material: material.value.trim(), brand: brand.value.trim(), colour: colour.value.trim(), hex: pickedHex, diameter, unopened: count, openGrams: isOpen.checked ? openGrams : null, barcode: barcode || null };
      if (!body.material || !body.colour) { toast("Material and colour are needed.", true); return; }
      if (!count && !isOpen.checked) { toast("Add at least one roll.", true); return; }
      save.disabled = true;
      try {
        const r = await api("/api/filament", body);
        state.filament = null; state.choices = null;
        toast("Saved " + r.filament.name);
        history.replaceState(null, "", "#/filament/" + r.filament.id); render();
        // Notes 7 + 13: tag the new roll (a Bambu roll's two tags as a set; other brands: RFID set or NFC tag).
        if ("NDEFReader" in window || !/bambu/i.test(r.filament.brand)) offerTags(r.filament, r.filament.open.length ? r.filament.open[0].id : null, () => render());
      } catch (e) {
        save.disabled = false;
        if (e.status === 409 && e.data && e.data.existing) {
          const ex = e.data.existing;
          if (confirm("You already have " + ex.name + " (" + ex.material + "). Add " + plural(count, "unopened roll") + " to it instead?")) {
            let f = ex;
            if (count) f = await change(ex.id, "/unopened", { delta: count }) || f;
            if (isOpen.checked) f = await change(ex.id, "/open-new", {}) || f;
            if (barcode) { try { await api("/api/barcode", { code: barcode, filamentId: ex.id, addUnopened: false }); } catch (err) { toast(err.message, true); } }
            state.filament = null;
            history.replaceState(null, "", "#/filament/" + ex.id); render();
          }
        } else if (e.status !== 401) toast(e.message, true);
      }
    });
    screen(header(barcode ? "New filament" : "Add filament", barcode ? "Barcode " + barcode : "Pick from the lists or type", { back: barcode ? "#/scan" : "#/filament" }),
      h("main", null, list("mv-materials", ch.materials), list("mv-brands", ch.brands), list("mv-colours", ch.colours.map(c => c.name)),
        h("label", { class: "field" }, h("span", { text: "Material" }), material),
        h("label", { class: "field" }, h("span", { text: "Brand" }), brand),
        h("label", { class: "field" }, h("span", { text: "Colour" }), h("div", { style: "display:flex;gap:10px;align-items:center" }, colour, preview, pickColour)),
        h("div", { class: "muted small", style: "margin:-4px 0 6px", text: "Diameter" }), seg,
        h("div", { class: "box stepper" }, h("span", { class: "l", text: "Unopened rolls" }), h("button", { class: "sq", "aria-label": "One less", onclick: () => step(-1) }, "−"), num, h("button", { class: "sq", "aria-label": "One more", onclick: () => step(1) }, "+")),
        h("label", { class: "check" }, isOpen, "Also one roll that's already open"), pctButton,
        h("div", { style: "height:12px" }), save), tabs("filament"));
    material.focus();
  }

  // ------------------------------------------------------------------ Stage 17: colours, empty rolls, spool tags, moves
  const S17 = () => window.MVStore;
  function sheet(title, ...kids) {
    const back = h("div", { class: "sheet-back", onclick: e => { if (e.target === back) close(); } }, h("div", { class: "sheet", role: "dialog", "aria-label": title }, h("h3", { text: title }), ...kids));
    const close = () => { back.remove(); if (back.onclose) back.onclose(); };
    back.close = close;
    document.body.append(back);
    return back;
  }
  // Note 1 (board 1): pick a colour. Bambu's official colours for the material, the code on the spool label, everyday
  // swatches for other brands, and any colour at all. onPick({ name, hex }).
  // Stage 28 (design A): for another brand the list is that brand's own colours, one tab per line (Elegoo · PLA Silk…);
  // Bambu's list and every brand's colours are one tap away. A multi-colour spool shows all its colours, keeps the first.
  function colourSheet(opts, onPick) {
    let picked = { name: opts.colour || "", hex: opts.hex || null };
    const BAMBU = window.MVBambuColours || [];
    const forMat = S17().bambuFor(opts.material || "");
    const bambuBrand = /bambu/i.test(opts.brand || "");
    const own = S17().brandFor(opts.brand || "");
    const brandName = (opts.brand || "").trim() || (own[0] && own[0][0]) || "";
    let mode = own.length ? "brand" : "bambu";
    let line = S17().brandLineFor(opts.brand || "", opts.material || "");
    const grid = h("div", { class: "cgrid" });
    const tabs = h("div", { class: "chips", role: "group", "aria-label": "Lines", style: "margin-top:4px" });
    const links = h("div", { style: "display:flex;gap:14px;flex-wrap:wrap;margin-top:8px" });
    const title = h("div", { class: "muted small", style: "margin:4px 0 6px" });
    const useBtn = h("button", { class: "btn primary" }, "Use this colour");
    const preview = swatch(picked.hex || "#8A8F96", "big");
    const nameBox = h("input", { class: "text", value: picked.name, maxlength: "80", "aria-label": "Colour name", placeholder: "Colour name" });
    const setPick = (name, hex) => {
      picked = { name: name || nameBox.value.trim(), hex };
      if (name) nameBox.value = name;
      preview.style.background = hex;
      useBtn.textContent = "Use " + (picked.name || "this colour");
      drawGrid();
    };
    const search = h("input", { class: "text", "aria-label": "Search colours" });
    const multi = hexes => { const s = swatch(hexes[0]); if (hexes.length > 1) s.style.background = "linear-gradient(135deg," + hexes.map((x, i) => x + " " + Math.round(i * 100 / hexes.length) + "% " + Math.round((i + 1) * 100 / hexes.length) + "%").join(",") + ")"; return s; };
    const link = (text, go) => h("button", { class: "linkish", style: "font-size:13px;color:var(--blue-text)", onclick: () => { mode = go; search.value = ""; drawGrid(); } }, text + " ›");
    function brandChips(list, where) {
      return list.map(c => {
        const hexes = c[3].split(";");
        const on = picked.hex && picked.hex.toUpperCase() === hexes[0] && picked.name.toLowerCase() === c[2].toLowerCase();
        return h("button", { class: "cchip" + (on ? " on" : ""), "aria-label": c[2] + ", " + c[0] + " " + c[1], onclick: () => setPick(c[2], hexes[0]) }, multi(hexes), h("span", { text: c[2] }), where ? h("span", { class: "muted small", text: c[0] + " " + c[1] }) : null);
      });
    }
    function drawGrid() {
      const w = search.value.trim().toLowerCase();
      tabs.replaceChildren(); links.replaceChildren(); tabs.style.display = "none";
      if (mode === "brand") {
        const forLine = S17().brandForLine(opts.brand, line);
        title.textContent = w ? brandName.toUpperCase() + " · SEARCH" : brandName.toUpperCase() + " · " + String(line || "").toUpperCase() + " — " + forLine.length + " colour" + (forLine.length === 1 ? "" : "s");
        tabs.style.display = "";
        tabs.replaceChildren(...S17().brandLines(opts.brand).map(l => h("button", { class: "chip" + (l === line ? " on" : ""), "aria-pressed": String(l === line), onclick: () => { line = l; search.value = ""; drawGrid(); } }, l)));
        search.placeholder = "Search all " + brandName + " colours…";
        const list = w ? S17().brandSearch(opts.brand, w, 30) : forLine;
        grid.replaceChildren(...brandChips(list, !!w));
        if (!list.length) grid.replaceChildren(h("div", { class: "muted small", text: "No " + brandName + " colour matches." }));
        links.append(link("Bambu Lab colours", "bambu"), link("Every brand", "every"));
        return;
      }
      if (mode === "every") {
        title.textContent = "EVERY BRAND'S COLOURS (search)";
        search.placeholder = "e.g. polymaker matte blue";
        const list = w ? S17().brandSearch(null, w, 30) : [];
        grid.replaceChildren(...brandChips(list, true));
        if (!list.length) grid.replaceChildren(h("div", { class: "muted small", text: w ? "No brand colour matches." : "Type a brand, line or colour name." }));
        if (own.length) links.append(link(brandName + " colours", "brand"));
        links.append(link("Bambu Lab colours", "bambu"));
        return;
      }
      title.textContent = forMat.length && !bambuBrand ? "BAMBU LAB · " + opts.material.toUpperCase() + " (to match a Bambu colour)" : forMat.length ? "BAMBU LAB OFFICIAL COLOURS · " + opts.material.toUpperCase() : "BAMBU LAB OFFICIAL COLOURS";
      search.placeholder = forMat.length ? "Search all Bambu colours…" : "Search Bambu colours: rosewood, jade…";
      const list = w ? BAMBU.filter(b => (b[2] + " " + b[0] + " " + b[1]).toLowerCase().includes(w)).slice(0, 24) : (forMat.length ? forMat : []).slice(0, 24);
      grid.replaceChildren(...list.map(b => {
        const on = picked.hex && picked.hex.toUpperCase() === b[3] && picked.name.toLowerCase() === b[2].toLowerCase();
        return h("button", { class: "cchip" + (on ? " on" : ""), "aria-label": b[2] + ", " + b[0] + ", code " + b[1], onclick: () => setPick(b[2], b[3]) }, swatch(b[3]), h("span", { text: b[2] }), w ? h("span", { class: "muted small", text: b[0] }) : null);
      }));
      if (!list.length) grid.replaceChildren(h("div", { class: "muted small", text: w ? "No Bambu colour matches." : "Bambu doesn't sell " + (opts.material || "this material") + ". Search above, or pick a swatch below." }));
      if (own.length) links.append(link(brandName + " colours", "brand"));
      links.append(link("Other brands' colours", "every"));
    }
    search.addEventListener("input", drawGrid);
    // Stage 29: the code is Bambu's own, so other brands' rolls don't show the box
    const codeFits = bambuBrand || !(opts.brand || "").trim();
    const code = h("input", { class: "text", inputmode: "numeric", maxlength: "6", placeholder: "e.g. 13204", "aria-label": "Code on the spool label" });
    code.addEventListener("input", () => { const b = S17().bambuByCode(code.value); if (b) { setPick(b[2], b[3]); if (opts.onMaterial && !opts.material) opts.onMaterial(b[0]); toast(b[2] + " · " + b[0]); } });
    nameBox.addEventListener("input", () => { picked.name = nameBox.value.trim(); if (!picked.hexTouched) { const g = S17().colourFor(picked.name, opts.material, opts.brand); preview.style.background = g; picked.hex = g; } useBtn.textContent = "Use " + (picked.name || "this colour"); });
    const palette = h("div", { class: "palette" }, BASIC.map(([n, x]) => h("button", { class: "psw", "aria-label": n, title: n, style: "background:" + x, onclick: () => { picked.hexTouched = true; setPick(nameBox.value.trim() || n, x); } })));
    const any = h("input", { type: "color", value: picked.hex || "#8A8F96", "aria-label": "Any colour", class: "anycolour" });
    any.addEventListener("input", () => { picked.hexTouched = true; setPick(nameBox.value.trim(), any.value.toUpperCase()); });
    const back = sheet("Pick the colour",
      h("div", { style: "display:flex;gap:10px;align-items:center;margin-bottom:10px" }, preview, nameBox),
      codeFits ? h("label", { class: "field" }, h("span", { text: "Code on the spool label (optional)" }), code) : null,
      title, tabs, search, grid, links,
      h("div", { class: "muted small", style: "margin:12px 0 6px", text: "Any colour" }), palette,
      h("label", { class: "check", style: "margin-top:10px" }, any, "More colours…"),
      h("div", { class: "muted small", style: "margin-top:8px", text: "Other brands' colours: SpoolmanDB (MIT). Close to the real colour, not measured." }),
      h("div", { class: "btns", style: "margin-top:12px" }, h("button", { class: "btn ghost", onclick: () => back.close() }, "Cancel"), useBtn));
    useBtn.addEventListener("click", () => {
      const name = nameBox.value.trim();
      if (!name) { toast("Give the colour a name.", true); return; }
      back.close();
      onPick({ name, hex: picked.hex || S17().colourFor(name, opts.material, opts.brand) });
    });
    drawGrid();
    if (picked.hex) setPick(picked.name, picked.hex);
  }
  const BASIC = [["White", "#FFFFFF"], ["Light grey", "#C8C8C8"], ["Grey", "#8E9089"], ["Dark grey", "#545454"], ["Black", "#000000"], ["Red", "#C12E1F"], ["Orange", "#FF6A13"], ["Yellow", "#F4EE2A"], ["Green", "#00AE42"], ["Dark green", "#1E5E32"],
    ["Light blue", "#8CC8F2"], ["Blue", "#0A2989"], ["Cyan", "#0086D6"], ["Pink", "#F55A74"], ["Purple", "#5E43B7"], ["Brown", "#9D432C"], ["Beige", "#F7E6DE"], ["Gold", "#E4BD68"], ["Silver", "#A6A9AA"], ["Mint", "#A5DAB7"]];

  // Note 12 (board 3): "Is this roll empty?", then (only if it had a tag set) "Keep tag set #12?". done(result|null).
  function emptyFlow(f, roll, done) {
    const sets = [...new Set((f.tags || []).filter(t => t.roll === roll.id && t.set).map(t => t.set.number))];
    const last = f.unopened === 0 && f.open.length === 1;
    const step1 = sheet("Is this roll empty?",
      h("div", { class: "muted", style: "margin-bottom:10px", text: f.name + " " + f.material + " is at " + gText(roll.grams) + ". If it's empty it comes off your list. The filament's info is kept so you can add a new roll in one tap." }),
      last ? h("div", { class: "note warn", text: "That was your last roll: it moves to Out of stock." }) : null,
      h("div", { class: "btns" }, h("button", { class: "btn ghost", onclick: () => { step1.close(); if (done) done(null); } }, "Not yet"),
        h("button", { class: "btn primary", onclick: () => { step1.close(); if (sets.length) step2(); else finish(true); } }, "Yes, it's empty")));
    function step2() {
      const n = sets.join(", #");
      const s2 = sheet("Keep tag set #" + n + "?",
        h("div", { class: "muted", style: "margin-bottom:12px", text: "Kept sets wait as “free” until you put them on a new roll." }),
        h("div", { class: "btns" }, h("button", { class: "btn ghost", onclick: () => { s2.close(); finish(false); } }, "Throw them out"), h("button", { class: "btn primary", onclick: () => { s2.close(); finish(true); } }, "Keep set #" + n)));
    }
    async function finish(keep) {
      try {
        const r = await api("/api/filament/" + f.id + "/roll/" + roll.id + "/empty", { keepTags: keep });
        replaceFilament(r.filament); state.filament = null;
        toast(r.outOfStock ? f.name + " moved to Out of stock" : "Roll taken off the list" + (r.keptSets.length ? " · set #" + r.keptSets.join(", #") + " kept" : r.retiredSets.length ? " · set #" + r.retiredSets.join(", #") + " thrown out" : ""));
        if (done) done(r);
      } catch (e) { toast(e.message, true); if (done) done(null); }
    }
  }
  // Rolls a logged print emptied, one at a time.
  async function emptiesAfterLog(empties) {
    for (const e of empties || []) {
      const { filament: f } = await api("/api/filament/" + e.filament);
      const roll = f.open.find(r => r.id === e.roll);
      if (!roll) continue;
      await new Promise(res => emptyFlow(f, roll, res));
    }
  }

  // Reading spool tags (Web NFC, Android Chrome). onTag(code) for each tag; returns stop().
  function listenTags(onTag, onState) {
    if (!("NDEFReader" in window)) { if (onState) onState("unsupported"); return () => { }; }
    const abort = new AbortController();
    (async () => {
      try {
        const r = new window.NDEFReader();
        await r.scan({ signal: abort.signal });
        if (onState) onState("ready");
        r.onreadingerror = () => toast("That tag couldn't be read. Try again.", true);
        r.onreading = ev => {
          let code = null;
          for (const rec of ev.message.records) { try { if (rec.recordType === "url" || rec.recordType === "text" || rec.recordType === "absolute-url") code = code || tagCodeFrom(new TextDecoder().decode(rec.data)); } catch (e) { } }
          if (!code && ev.serialNumber) code = ev.serialNumber.replace(/:/g, "").toLowerCase();
          if (!code) return;
          if (navigator.vibrate) navigator.vibrate(40);
          onTag(/^f-([0-9a-f-]{36})$/i.test(code) ? "MVF1:" + code.slice(2) : "NFC:" + code.toLowerCase());
        };
      } catch (e) { if (onState) onState("error", e); toast(e.name === "NotAllowedError" ? "Allow NFC for Maker Control Panel Mobile, and turn NFC on in the phone's settings." : "NFC couldn't start: " + (e.message || e), true); }
    })();
    return () => abort.abort();
  }
  // Note 7 (board 5): a Bambu roll's two tags become numbered set #N. first = a tag already read (or null).
  async function tapTwoSheet(f, rollId, first, done) {
    const tags = await api("/api/tags");
    const codes = first ? [first] : [];
    const num = h("input", { class: "text setnum", inputmode: "numeric", value: String(tags.next), "aria-label": "Set number to write on both tags" });
    const card = i => { const got = codes[i]; return h("div", { class: "tagcard" + (got ? " got" : i === codes.length ? " wait" : "") }, h("div", { class: "small", text: "TAG " + (i + 1) + (i ? " · other side" : " · one side") }), h("div", { style: "font-weight:600", text: got ? "Read ✓" : i === codes.length ? "Waiting…" : "—" }), h("div", { class: "muted small", text: got ? got.replace(/^NFC:/, "") : i ? "flip the spool" : "hold the phone to it" })); };
    const cards = h("div", { style: "display:flex;gap:10px;margin-bottom:12px" });
    const words = h("div", { class: "nfcwords", text: "" });
    const save = h("button", { class: "btn primary" }, "Save");
    const draw = () => { cards.replaceChildren(card(0), card(1)); words.textContent = codes.length >= 2 ? "Both tags read." : codes.length ? "Now tap the 2nd tag on the other side of the spool." : "Tap one of the spool's tags."; save.disabled = !codes.length; };
    const stop = listenTags(async code => {
      if (codes.includes(code) || codes.length >= 2) return;
      const look = await api("/api/lookup?code=" + encodeURIComponent(code));
      if (look.set || look.freeSet) { toast("That tag is already in set #" + (look.set || look.freeSet).number + ".", true); return; }
      codes.push(code); draw();
    }, st => { if (st === "unsupported") words.textContent = "This browser can't read tags (Android + Chrome can). You can still give the set a number on the laptop."; });
    const back = sheet((f.brand ? f.brand + " " : "") + f.colour + " · spool tags", cards, words,
      h("div", { class: "box", style: "padding:10px 12px;margin-top:10px" }, h("div", { style: "display:flex;align-items:center;gap:10px" }, h("label", { style: "flex:1", text: "Set number to write on both tags" }), arrows(num, 1, 99999)),
        h("div", { class: "muted small", style: "margin-top:6px", text: "Next free number. The set remembers: " + f.material + " · " + f.colour + "." })),
      h("div", { class: "btns", style: "margin-top:12px" }, h("button", { class: "btn ghost", onclick: () => back.close() }, "Skip"), save));
    back.onclose = stop;
    save.addEventListener("click", async () => {
      try {
        const r = await api("/api/tag-set", { codes, number: parseInt(num.value, 10), filamentId: f.id, rollId: rollId || null });
        back.close(); replaceFilament(r.filament); toast("Set #" + r.set.number + " saved · write " + r.set.number + " on both tags"); if (done) done(r.filament);
      } catch (e) { toast(e.message, true); }
    });
    draw();
  }
  // Notes 7 + 13 (board 4): tag a new roll. Bambu filament → its two tags as a set; other brands → "RFID set or NFC tag?".
  async function offerTags(f, rollId, done) {
    if (/bambu/i.test(f.brand)) { await tapTwoSheet(f, rollId, null, done); return; }
    const tags = await api("/api/tags?filament=" + f.id);
    let mode = "rfid";
    const body = h("div");
    const seg = h("div", { class: "seg" });
    const close = () => back.close();
    let stop = () => { };
    const drawSeg = () => seg.replaceChildren(h("button", { class: mode === "rfid" ? "on" : "", onclick: () => { mode = "rfid"; drawSeg(); draw(); } }, "RFID set"), h("button", { class: mode === "nfc" ? "on" : "", onclick: () => { mode = "nfc"; drawSeg(); draw(); } }, "NFC tag"));
    async function putSet(set) {
      if (set.warning && !confirm(set.warning + " Use it anyway?")) return;
      try { await api("/api/tag-set/" + set.id + "/put", { filamentId: f.id, rollId: rollId || null }); close(); toast("Set #" + set.number + " is on this roll"); state.filament = null; if (done) done(); } catch (e) { toast(e.message, true); }
    }
    function draw() {
      stop();
      const words = h("div", { class: "muted small", style: "margin:8px 0", text: "NDEFReader" in window ? "Tap one of the tags now…" : "This browser can't read tags. Pick the number you wrote on them." });
      if (mode === "rfid") {
        const free = tags.sets.filter(x => x.free);
        body.replaceChildren(words, h("div", { class: "muted small", text: "Or pick the number you wrote on them · free sets" }),
          free.length ? h("div", { class: "rows" }, free.map(x => h("button", { class: "lrow", onclick: () => putSet(x) }, h("span", { class: "setbadge", text: String(x.number) }), swatch(x.hex), h("span", { class: "mid" }, h("span", { class: "n", text: x.material + " · " + x.colour }), x.warning ? h("span", { class: "s", style: "color:var(--low)", text: "different" }) : h("span", { class: "s", style: "color:var(--ok)", text: "same colour ✓" }))))) : h("div", { class: "muted small", style: "padding:6px 0", text: "No free sets yet. Keep a set when a Bambu spool empties." }));
        stop = listenTags(async code => {
          const look = await api("/api/lookup?code=" + encodeURIComponent(code));
          const set = look.freeSet || look.set;
          if (!set) { toast("That tag isn't in a numbered set. Use NFC tag for a single tag, or add it when its Bambu spool is added.", true); return; }
          const full = tags.sets.find(x => x.id === set.id) || set;
          if (look.found && !confirm("Set #" + set.number + " is on " + look.filament.name + " now. Move it to this roll?")) return;
          putSet(full);
        });
      } else {
        body.replaceChildren(words, h("div", { class: "muted small", text: "Tap a Maker Control Panel NFC sticker (written with Write a tag, or a blank one)." }));
        stop = listenTags(async code => {
          try { await api("/api/tag", { code, filamentId: f.id, rollId: rollId || null }); close(); toast("Tag is on this roll"); state.filament = null; if (done) done(); } catch (e) { toast(e.message, true); }
        });
      }
    }
    const back = sheet("Tag this roll?", h("div", { class: "muted small", style: "margin-bottom:10px", text: "Non-Bambu roll. Pick how you'll find it later." }), seg, body,
      h("div", { class: "btns", style: "margin-top:12px" }, h("button", { class: "btn ghost", onclick: close }, "No tag")));
    back.onclose = () => stop();
    drawSeg(); draw();
  }
  // Which roll is it on? (open rolls, or an unopened one). pick(rollId|null)
  function rollPick(f, pick) {
    const items = f.open.map((r, i) => h("button", { class: "lrow", onclick: () => { back.close(); pick(r.id); } }, swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: "Open roll " + (i + 1) }), h("span", { class: "s", text: gText(r.grams) + " left" + ((f.tags || []).some(t => t.roll === r.id) ? " · has a tag" : "") }))));
    if (f.unopened) items.push(h("button", { class: "lrow", onclick: () => { back.close(); pick(null); } }, swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: "An unopened roll" }), h("span", { class: "s", text: f.unopened + " unopened" }))));
    if (items.length === 1) { pick(f.open.length ? f.open[0].id : null); return; }
    if (!items.length) { toast("This filament has no rolls. Add one first.", true); return; }
    const back = sheet("Which roll is it on?", h("div", { class: "rows" }, items), h("div", { class: "btns", style: "margin-top:10px" }, h("button", { class: "btn ghost", onclick: () => back.close() }, "Cancel")));
  }

  // Note 8 (board 6): move the filament in slot s of machine m to another slot or machine.
  async function moveSheet(fromM, fromS, filamentInfo) {
    const { machines } = await api("/api/machines");
    let target = machines.find(x => fromM && x.id !== fromM.id) || machines[0];
    let pick = null, displaced = "storage";
    const chips = h("div", { class: "pchips" }), list = h("div", { class: "rows" }), opts = h("div");
    const go2 = h("button", { class: "btn primary", disabled: true }, "Move");
    const draw = () => {
      chips.replaceChildren(...machines.map(x => h("button", { class: "pchip" + (target && target.id === x.id ? " on" : ""), onclick: () => { target = x; pick = null; draw(); } }, x.name.replace(/^(Bambu Lab|Snapmaker) /, ""))));
      list.replaceChildren(...(target ? target.slots : []).filter(x => !(fromM && target.id === fromM.id && x.slot === fromS.slot)).map(x => h("button", { class: "lrow" + (pick && pick.slot === x.slot ? " on" : ""), onclick: () => { pick = x; draw(); } },
        h("span", { class: "slabel", text: x.label }), x.filament ? swatch(x.filament.hex) : h("span", { class: "sw grey" }), h("span", { class: "mid" }, h("span", { class: "n", text: x.filament ? x.filament.name + " " + x.filament.material : "(empty)" })), pick && pick.slot === x.slot ? h("span", { class: "pill", text: "here" }) : null)));
      opts.replaceChildren();
      if (pick && pick.filament) {
        const radio = (v, text) => h("label", { class: "radiorow" + (displaced === v ? " on" : "") }, h("input", { type: "radio", name: "disp", checked: displaced === v, onchange: () => { displaced = v; draw(); } }), text);
        opts.replaceChildren(h("div", { style: "font-weight:600;margin:10px 0 6px", text: pick.label + " has " + pick.filament.name + " " + pick.filament.material + ". What happens to it?" }),
          radio("storage", "Back to storage" + (fromM ? " · " + fromS.label + " left empty" : "")),
          fromM ? radio("swap", "Swap · it goes into " + fromM.name.replace(/^(Bambu Lab|Snapmaker) /, "") + " " + fromS.label) : null,
          radio("elsewhere", "Somewhere else · pick a machine + slot next"));
      }
      go2.disabled = !pick;
      go2.textContent = pick ? "Move " + filamentInfo.name.split(" ").slice(-1)[0] : "Move";
    };
    const back = sheet("Move " + filamentInfo.name + " " + (filamentInfo.material || ""),
      h("div", { class: "muted small", style: "margin-bottom:8px", text: fromM ? "From " + fromM.name.replace(/^(Bambu Lab|Snapmaker) /, "") + " · " + fromS.label + ". Pick where it goes." : "Pick where it goes." }),
      chips, list, opts, h("div", { class: "btns", style: "margin-top:12px" }, h("button", { class: "btn ghost", onclick: () => back.close() }, "Cancel"), go2));
    // A displaced roll picked "somewhere else": cancelling its move leaves it in storage; the machine page refreshes either way.
    if (!fromM) back.onclose = () => { if (!moved) render(); };
    let moved = false;
    go2.addEventListener("click", async () => {
      try {
        const r = await api("/api/move", { from: fromM ? { machine: fromM.id, slot: fromS.slot } : null, filament: filamentInfo.id, to: { machine: target.id, slot: pick.slot }, displaced: pick.filament ? displaced : "storage" });
        moved = true; back.close(); state.filament = null;
        toast(filamentInfo.name + " → " + target.name.replace(/^(Bambu Lab|Snapmaker) /, "") + " " + pick.label);
        if (r.displaced) await moveSheet(null, null, r.displaced); else render();
      } catch (e) { toast(e.message, true); }
    });
    draw();
  }

  // Board 11 (phone version): the numbered tag sets.
  async function tagSetsScreen() {
    const data = await api("/api/tags");
    const rows = data.sets.map(x => h("div", { class: "frow" }, h("span", { class: "setbadge", text: String(x.number) }), swatch(x.hex),
      h("span", { class: "mid" }, h("span", { class: "n", text: x.material + " · " + x.colour }), h("span", { class: "s", style: x.free ? "color:var(--ok)" : "", text: x.retired ? "Thrown out" : x.free ? "Free · waiting for a roll" : "On " + x.filament.name + " " + x.filament.material + (x.roll ? "" : " (unopened)") })),
      x.retired ? null : h("button", { class: "btn small", style: "flex:0 0 auto", onclick: async () => {
        const choice = x.free ? (confirm("Throw out set #" + x.number + "? Its number won't be used again.") ? "retire" : null) : (confirm("Take set #" + x.number + " off its roll and keep it free?") ? "free" : null);
        if (!choice) return;
        try { await api("/api/tag-set/" + x.id + "/" + choice, {}); render(); } catch (e) { toast(e.message, true); }
      } }, x.free ? "Throw out" : "Take off")));
    screen(header("Tag sets", data.sets.length + " sets · next free #" + data.next, { back: "#/more" }), h("main", null,
      h("div", { class: "note", text: "Reused Bambu RFID tags, 2 per spool, with the number written on them. A set remembers the Bambu material and colour it came with (that's what the printer reads). Put a free set on a roll from that roll's page or when you open a new roll." }),
      rows.length ? h("div", { class: "rows" }, rows) : h("div", { class: "muted", text: "No sets yet. Adding a Bambu roll asks you to tap its 2 tags." })), tabs("more"));
  }
  const star = f => f.favourite ? "★ " : "";
  const favFirst = list => list.slice().sort((a, b) => (b.favourite ? 1 : 0) - (a.favourite ? 1 : 0));

  // ------------------------------------------------------------------ scanning (photo → read in this browser)
  let readerReady = null;
  function reader() {
    if (!window.ZXing) throw new Error("The scanner didn't load. Reload the page.");
    if (readerReady) return readerReady;
    const Z = window.ZXing, hints = new Map();
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.QR_CODE, Z.BarcodeFormat.DATA_MATRIX, Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8,
      Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.ITF]);
    const r = new Z.MultiFormatReader(); r.setHints(hints);
    return (readerReady = r);
  }
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That picture couldn't be opened.")); };
      img.src = url;
    });
  }
  function tryRead(img, maxSide, crop) {
    const Z = window.ZXing;
    const sw = img.naturalWidth * crop, sh = img.naturalHeight * crop, sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) / 2;
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * scale)); c.height = Math.max(1, Math.round(sh * scale));
    c.getContext("2d", { willReadFrequently: true }).drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    try {
      const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)));
      return reader().decode(bitmap).getText();
    } catch (e) { return null; } finally { reader().reset(); }
  }
  async function readCode(file) {
    const { img, url } = await loadImage(file);
    try {
      for (const [side, crop] of [[1400, 1], [2200, 1], [1400, 0.6], [900, 1], [2200, 0.5]]) {
        const text = tryRead(img, side, crop);
        if (text) return { text, url };
        await new Promise(r => setTimeout(r, 0));
      }
      return { text: null, url };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
  }
  async function scanScreen() {
    const pad = h("div", { class: "scanpad" }, h("div", { class: "frame" }, h("i")), h("div", { class: "muted", text: "Take a picture of a Maker Control Panel QR label, or the barcode on a filament box or a supply" }));
    const out = h("div");
    const camera = h("input", { type: "file", accept: "image/*", capture: "environment", class: "hidden" });
    const gallery = h("input", { type: "file", accept: "image/*", class: "hidden" });
    const typed = h("input", { class: "text", inputmode: "numeric", autocomplete: "off", "aria-label": "Barcode number", placeholder: "Or type the barcode number" });
    async function handle(file) {
      if (!file) return;
      pad.replaceChildren(h("div", { class: "muted", text: "Reading the code…" }));
      try {
        const { text, url } = await readCode(file);
        const shot = h("img", { alt: "Your picture", src: url });
        shot.addEventListener("load", () => URL.revokeObjectURL(url));
        if (!text) {
          pad.replaceChildren(shot, h("div", { class: "muted", text: "No code found. Get closer, hold steady, and make sure the whole code is in the picture." }));
          return;
        }
        pad.replaceChildren(shot);
        await lookup(text);
      } catch (e) { pad.replaceChildren(h("div", { class: "muted", text: e.message })); }
    }
    async function lookup(code) {
      out.replaceChildren(h("div", { class: "muted", text: "Looking it up…" }));
      try {
        const r = await api("/api/lookup?code=" + encodeURIComponent(code));
        state.lastScan = r;
        if (r.drawer) { go("#/drawer/" + r.drawer); return; }
        if (r.found && r.supply) out.replaceChildren(SUP().foundCard(r.supply, { next: () => { out.replaceChildren(); typed.value = ""; } }));
        else if (r.found) out.replaceChildren(found(r.filament, r.via));
        else if (r.label) out.replaceChildren(h("div", { class: "note warn", text: r.message }));
        else go("#/learn/" + encodeURIComponent(r.code));
      } catch (e) { out.replaceChildren(h("div", { class: "note warn", text: e.message })); }
    }
    function found(f, via) {
      const card = h("div", { class: "result" });
      function draw(x) {
        if (x) f = x;
        const first = f.open[0];
        const what = first ? "open roll at " + gText(first.grams) : f.unopened + " unopened";
        card.replaceChildren(
          h("div", { class: "who" }, swatch(f.hex), h("div", { style: "flex:1;min-width:0" }, h("div", { style: "font-weight:600", text: f.name + " · " + f.material }),
            h("div", { class: "muted small", text: (via === "label" ? "Found from its QR label" : "Found from its barcode") + " · " + what }))),
          h("div", { class: "btns" },
            first ? h("button", { class: "btn", disabled: first.grams === null || first.grams === 0, onclick: () => change(f.id, "/roll/" + first.id, { deltaGrams: -10 }, draw) }, "−10 g") : null,
            first ? h("button", { class: "btn", onclick: () => gramsSheet(f, first, draw) }, "Grams…") : null,
            h("button", { class: "btn primary", onclick: () => go("#/filament/" + f.id) }, "Open it")));
      }
      draw();
      return card;
    }
    camera.addEventListener("change", () => handle(camera.files[0]));
    gallery.addEventListener("change", () => handle(gallery.files[0]));
    typed.addEventListener("keydown", e => { if (e.key === "Enter" && typed.value.trim()) lookup(typed.value.trim()); });
    screen(header("Scan from a photo", "If the live camera doesn't work", { back: "#/scan" }),
      h("main", null, pad, out, camera, gallery,
        h("button", { class: "btn primary wide", onclick: () => camera.click() }, "Take a picture"),
        h("div", { class: "btns", style: "margin-top:10px" }, h("button", { class: "btn ghost", onclick: () => gallery.click() }, "Choose a picture"),
          h("button", { class: "btn ghost", onclick: () => { if (typed.value.trim()) lookup(typed.value.trim()); else typed.focus(); } }, "Look up number")),
        h("div", { style: "height:10px" }), typed,
        h("div", { class: "note small", style: "margin-top:14px", text: "The picture is read here on the phone and isn't saved or sent anywhere. Tip: the live camera (Scan) doesn't take a picture at all." })), tabs("scan"));
  }
  async function learnScreen(code, move) {
    const data = await loadFilament(true);
    let pick = null;
    const list = h("div", { class: "rows" });
    const addOne = h("input", { type: "checkbox", checked: !move && !/^NFC:/.test(code) });
    const remember = h("button", { class: "btn primary wide", disabled: true, style: "position:sticky;bottom:72px;z-index:5;box-shadow:0 -8px 16px rgba(0,0,0,.45)" }, "Remember this barcode");
    let words = [];
    function draw() {
      const shown = data.filaments.filter(f => matches(f, words)).slice(0, 80);
      list.replaceChildren(...shown.map(f => {
        const radio = h("input", { type: "radio", name: "pick", checked: pick === f.id, "aria-label": f.name });
        const row = h("label", { class: "frow" + (pick === f.id ? " on" : "") }, radio, swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: f.name }), h("span", { class: "s", text: rollsText(f) })));
        radio.addEventListener("change", () => { pick = f.id; remember.disabled = false; remember.textContent = (/^NFC:/.test(code) ? "Remember this tag: " : "Remember: ") + f.name; draw(); });
        return row;
      }));
      if (!shown.length) list.replaceChildren(h("div", { class: "muted", text: "No filament matches. Try fewer words, or add it as new." }));
    }
    remember.addEventListener("click", async () => {
      remember.disabled = true;
      // Stage 17: a spool tag points at one roll. A Bambu tag asks for its 2nd tag and becomes a numbered set.
      if (/^NFC:/.test(code)) {
        const { filament: f } = await api("/api/filament/" + pick);
        remember.disabled = false;
        rollPick(f, async rid => {
          const look = await api("/api/lookup?code=" + encodeURIComponent(code));
          if (look.set || look.freeSet) {
            const set = look.set || look.freeSet;
            const all = (await api("/api/tags?filament=" + f.id)).sets.find(x => x.id === set.id);
            if (all && all.warning && !confirm(all.warning + " Use it anyway?")) return;
            try { await api("/api/tag-set/" + set.id + "/put", { filamentId: f.id, rollId: rid }); toast("Set #" + set.number + " moved"); history.replaceState(null, "", "#/filament/" + f.id); render(); } catch (e) { toast(e.message, true); }
            return;
          }
          if (bambuTag(code) && !move) { await tapTwoSheet(f, rid, code, () => { history.replaceState(null, "", "#/filament/" + f.id); render(); }); return; }
          try { await api("/api/tag", { code, filamentId: f.id, rollId: rid }); toast(move ? "Tag moved" : "Tag remembered"); history.replaceState(null, "", "#/filament/" + f.id); render(); } catch (e) { toast(e.message, true); }
        });
        return;
      }
      try {
        const r = await api("/api/barcode", { code, filamentId: pick, addUnopened: addOne.checked });
        replaceFilament(r.filament);
        toast(move ? "Tag moved" : /^NFC:/.test(code) ? "Tag remembered" : "Barcode remembered");
        history.replaceState(null, "", "#/filament/" + r.filament.id); render();
      } catch (e) { remember.disabled = false; if (e.status !== 401) toast(e.message, true); }
    });
    draw();
    const tag = /^NFC:/.test(code);
    if (tag) remember.textContent = move ? "Move the tag here" : "Remember this tag";
    screen(header(move ? "Move this tag" : tag ? "New NFC tag" : "New barcode", (tag ? "Tag " + code.slice(4) : code) + (move ? " · pick its new roll" : " · not known yet"), { back: tag ? "#/nfc" : "#/learn/" + encodeURIComponent(code) }),
      h("main", null,
        h("div", { class: "note blue", text: move
          ? "Pick the roll this tag is on now. From then on, tapping it opens that roll. Nothing else changes."
          : tag
          ? "Which roll is this tag on? Pick its filament once and Maker Control Panel remembers the tag. Next time, tapping it opens the filament straight away."
          : "Which filament is this box? Pick it once and Maker Control Panel remembers the barcode. Next time, scanning it finds the filament straight away." }),
        searchBox("Search: brand, material, colour…", "", v => { words = v.toLowerCase().split(/\s+/).filter(Boolean); draw(); }),
        list,
        h("button", { class: "btn dashed wide", style: "margin-top:8px", onclick: () => go("#/add/" + encodeURIComponent(code)) }, "+ It's a new filament"),
        tag ? null : h("label", { class: "check", style: "margin-top:8px" }, addOne, "Also add 1 unopened roll now"),
        tag ? h("button", { class: "btn ghost wide", style: "margin-top:8px", onclick: () => go("#/learn/" + encodeURIComponent(code) + "/supply") }, "It's on a supply instead…") : null,
        remember), tabs("scan"));
  }

  // ------------------------------------------------------------------ NFC tags (Stage 11)
  // A tag holds a link to this laptop ending in  #/tag/f-<filament id>  (or #/tag/<random> for a blank tag that
  // asks which roll it's on the first time). Tags are written once with a free app such as "NFC Tools".
  function tagLink(code) { return location.origin + location.pathname + "#/tag/" + code; }
  async function copyText(text) {
    // The modern clipboard only works on secure (https) pages; the phone page is plain http on your Wi-Fi,
    // so fall back to the older copy command, which phones still allow after a tap.
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); toast("Link copied"); return; } } catch (e) { }
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed"; box.style.top = "0"; box.style.left = "0"; box.style.opacity = "0";
    document.body.appendChild(box);
    box.focus(); box.select(); box.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    box.remove();
    toast(ok ? "Link copied" : "Press and hold the link to copy it", !ok);
  }
  function tagSteps(link) {
    const linkBox = h("div", { class: "box mono", style: "word-break:break-all;user-select:all", text: link });
    const write = h("button", { class: "btn primary wide" }, "Write with this phone");
    write.addEventListener("click", () => writeTag(link, write));
    return [linkBox, "NDEFReader" in window ? write : null,
      h("div", { style: "height:8px" }),
      h("button", { class: "btn wide", onclick: () => copyText(link) }, "Copy the link"),
      h("div", { class: "box", style: "margin-top:12px" }, h("h2", { text: "Or write it with the NFC Tools app (once)" }),
        h("ol", { class: "steps" },
          h("li", { text: "Open the NFC Tools app (free on Google Play)." }),
          h("li", { text: "Write › Add a record › URL / URI." }),
          h("li", { text: "Paste the link exactly as copied (it starts with https://)." }),
          h("li", { text: "Tap Write and hold the tag to the back of the phone." }))),
      h("div", { class: "note small", text: "Tapping the tag with Maker Control Panel Mobile closed: Android asks to open the link, and it opens Maker Control Panel Mobile at this roll. With Tap a tag open, there's no prompt. NTAG213/215/216 tags all work." })];
  }
  async function nfcScreen(id) {
    const data = await api("/api/filament/" + id);
    const f = data.filament;
    screen(header("NFC tag", f.name, { back: "#/filament/" + id }), h("main", null,
      h("div", { class: "note blue", text: "Stick an NFC tag on this roll (or its spool) and write this link to it. Tapping the tag with the phone then opens this filament." }),
      ...tagSteps(tagLink("f-" + f.id))), tabs("filament"));
  }
  function blankTagScreen() {
    const bytes = new Uint8Array(6); crypto.getRandomValues(bytes);
    const code = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    screen(header("Blank NFC tags", "Write now, pick the roll later", { back: "#/nfc" }), h("main", null,
      h("div", { class: "note blue", text: "Each tag needs its own link. Write this one to a tag; the first time you tap it, Maker Control Panel asks which roll it's on. For the next tag, tap “New link”." }),
      ...tagSteps(tagLink(code)),
      h("button", { class: "btn ghost wide", style: "margin-top:10px", onclick: () => blankTagScreen() }, "New link")), tabs("more"));
  }
  async function tagScreen(code) {
    const m = /^f-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(code || "");
    const lookupCode = m ? "MVF1:" + m[1] : /^[0-9a-z-]{4,40}$/i.test(code || "") ? "NFC:" + code.toLowerCase() : null;
    if (!lookupCode) { errorScreen("NFC tag", new Error("This tag's link isn't one Maker Control Panel made."), "#/filament"); return; }
    const r = await api("/api/lookup?code=" + encodeURIComponent(lookupCode));
    if (r.found && r.via === "slot") { history.replaceState(null, "", "#/machine/" + r.machine + "/slot/" + r.slot); render(); return; }
    if (r.found) { history.replaceState(null, "", r.supply ? "#/supply/" + r.supply.id : "#/filament/" + r.filament.id); render(); return; }
    if (r.label) { errorScreen("NFC tag", new Error(r.message), "#/filament"); return; }
    history.replaceState(null, "", "#/learn/" + encodeURIComponent(r.code)); render();
  }

  // ------------------------------------------------------------------ supplies (Stage 11)
  async function suppliesScreen(drawerId) {
    const data = await api("/api/supplies");
    const drawer = drawerId ? data.drawers.find(d => d.id === drawerId) : null;
    if (drawerId && !drawer && drawerId !== "unsorted") { errorScreen("Supplies", new Error("That drawer is not in your supplies any more."), "#/supplies"); return; }
    const body = h("main");
    let words = [];
    function itemRow(x) {
      const n = h("span", { class: "num", text: String(x.quantity) });
      async function step(delta) {
        try {
          const r = await api("/api/supply/" + x.id + "/quantity", { delta });
          Object.assign(x, r.supply); draw();
        } catch (e) { if (e.status !== 401) toast(e.message, true); }
      }
      return h("div", { class: "box stepper" + (x.out ? " out" : x.low ? " low" : "") },
        h("button", { class: "l open", "aria-label": "Open " + x.name, onclick: () => go("#/supply/" + x.id) }, h("span", { class: "n", text: x.name }), h("span", { class: "s", text: [x.size, x.category, x.out ? "Out" : x.low ? "Low" : ""].filter(Boolean).join(" · ") })),
        h("button", { class: "sq", "aria-label": "One less " + x.name, disabled: x.quantity === 0, onclick: () => step(-1) }, "−"), n,
        h("button", { class: "sq", "aria-label": "One more " + x.name, onclick: () => step(1) }, "+"));
    }
    const inDrawer = x => drawerId === "unsorted" ? !x.drawer : x.drawer === drawerId;
    const list = h("div", { class: "rows" });
    function drawList() {
      const items = data.items.filter(x => inDrawer(x) && words.every(w => (x.name + " " + x.size + " " + x.category + " " + x.notes).toLowerCase().includes(w)));
      list.replaceChildren(...(items.length ? items.map(itemRow) : [h("div", { class: "muted", text: words.length ? "Nothing matches." : "This drawer is empty." })]));
    }
    function draw() {
      if (drawerId) {
        if (!body.firstChild) body.replaceChildren(searchBox("Search this drawer…", "", v => { words = v.toLowerCase().split(/\s+/).filter(Boolean); drawList(); }), list,
          h("button", { class: "btn dashed wide", style: "margin-top:8px", onclick: () => go("#/add-supply") }, "+ Add a supply"));
        drawList();
        return;
      }
      const drawers = data.drawers.map(d => h("button", { class: "frow", onclick: () => go("#/drawer/" + d.id) },
        h("span", { class: "mid" }, h("span", { class: "n", text: d.name }), h("span", { class: "s", text: plural(d.count, "item") + (d.note ? " · " + d.note : "") }))));
      const unsorted = data.items.filter(x => !x.drawer).length;
      if (unsorted) drawers.push(h("button", { class: "frow", onclick: () => go("#/drawer/unsorted") }, h("span", { class: "mid" }, h("span", { class: "n", text: "Unsorted" }), h("span", { class: "s", text: plural(unsorted, "item") }))));
      body.replaceChildren(
        data.low ? h("button", { class: "note warn wide", style: "text-align:left", onclick: () => go("#/shopping") }, plural(data.low, "item") + " low or out › Shopping list") : "",
        drawers.length ? h("div", { class: "rows" }, drawers) : h("div", { class: "muted", text: "No supplies yet. Add drawers and items on the laptop (Workshop › Supplies), or add one here." }),
        h("button", { class: "btn dashed wide", style: "margin-top:10px", onclick: () => go("#/add-supply") }, "+ Add a supply"));
    }
    draw();
    const title = drawer ? drawer.name : drawerId === "unsorted" ? "Unsorted" : "Supplies";
    const sub = drawer ? (drawer.note || plural(drawer.count, "item")) : drawerId ? "Items not in a drawer" : plural(data.items.length, "item") + " in " + plural(data.drawers.length, "drawer");
    screen(header(title, sub, { back: drawerId ? "#/supplies" : "#/home" }), body, tabs("supplies"));
  }

  // ------------------------------------------------------------------ to print
  async function toPrintScreen() {
    const data = await api("/api/toprint");
    const rows = data.items.map(x => h("div", { class: "box" },
      h("div", { style: "display:flex;gap:10px;align-items:flex-start" },
        h("span", { class: "mid", style: "flex:1;min-width:0" },
          h("span", { class: "n", style: "display:block;font-weight:600", text: x.title + (x.copies > 1 ? "  ×" + x.copies : "") + (x.reprint ? "  · Reprint" : "") }),
          h("span", { class: "s", style: "display:block", text: [x.file, x.plates ? "plate " + x.plates : "", x.machine || "any machine", x.grams ? Math.round(x.grams) + " g" : ""].filter(Boolean).join(" · ") }),
          x.note ? h("span", { class: "s", style: "display:block", text: x.note }) : null),
        h("span", { class: "sws" }, ...x.colours.slice(0, 4).map(c => swatch(c)))),
      h("button", { class: "btn wide", style: "margin-top:10px", onclick: () => go("#/log/" + x.id) }, "Printed it…")));
    const needs = data.needed.map(n => h("div", { class: "s" }, swatch(n.hex), " " + n.name + " · " + Math.round(n.grams) + " g " + (n.enough ? "✓ have" : n.have == null ? "" : "· only ~" + Math.round(n.have) + " g left")));
    screen(header("To print", plural(data.items.length, "thing") + " waiting", { back: "#/home" }),
      h("main", null,
        rows.length ? h("div", null, rows) : h("div", { class: "muted", text: "Nothing on the list. Add things on the laptop (Print log › To print)." }),
        needs.length ? h("div", { class: "box", style: "margin-top:14px" }, h("h2", { text: "Filament needed" }), ...needs) : null), tabs("home"));
  }

  // ------------------------------------------------------------------ the phone's own copy (IndexedDB) and sync
  const DB_NAME = "makervault-mobile";
  function idb() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async function loadStore() {
    try {
      const db = await idb();
      return await new Promise(resolve => {
        const q = db.transaction("kv").objectStore("kv").get("store");
        q.onsuccess = () => resolve(q.result ? JSON.parse(q.result) : null);
        q.onerror = () => resolve(null);
      });
    } catch (e) { return null; }
  }
  async function saveNow() {
    const db = await idb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(JSON.stringify(store), "store");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  }
  let saveTimer = 0, syncTimer = 0;
  function changedLocally() {
    state.filament = null; state.projects = null;
    clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow().catch(() => toast("Couldn't save on this phone. Is its storage full?", true)), 300);
    clearTimeout(syncTimer); syncTimer = setTimeout(() => runSync(false), 4000);
  }
  function waiting() { try { return E.diff(JSON.parse(JSON.stringify(store)), true).length + store.outbox.length; } catch (e) { return store.outbox.length; } }
  function folderName() { return store.state.test ? "MakerVault Sync (test library)" : (CONFIG.syncFolder || "MakerVault Sync"); }
  function setSync(phase, message) { sync.phase = phase; sync.message = message || ""; updatePills(); }
  async function runSync(interactive) {
    if (!store.state.deviceId || store.state.removed || sync.busy) return;
    if (!navigator.onLine) { setSync("offline"); return; }
    sync.busy = true;
    try {
      const ok = await Drive.ready(interactive);
      if (!ok) { setSync("signin"); return; }
      setSync("syncing");
      const r = await E.sync(store, Drive.cloud, store.state.folderId, saveNow);
      setSync("synced");
      if (r.received > 0) {
        state.filament = null; state.projects = null;
        const h = location.hash;
        if (/^#\/(home|filament|supplies|drawer|toprint|shopping|projects)?$/.test(h) || /^#\/(drawer|supply)\/[^/]+$/.test(h) || h === "" || h === "#/") render();
      }
      if (r.notes.length) console.log("Sync notes", r.notes);
    } catch (e) {
      if (e && e.signIn) setSync("signin", e.message);
      else if (!navigator.onLine) setSync("offline");
      else setSync("error", e.message || String(e));
      if (store.state.removed) render();
    } finally { sync.busy = false; }
    checkSync();
  }

  // ------------------------------------------------------------------ setup: Google sign-in, then "Use this library"
  async function setupScreen(message) {
    const status = h("div", { class: message ? "note warn" : "hidden", text: message || "" });
    const steps = h("div");
    const configured = !!CONFIG.googleClientId;
    const testBox = h("input", { type: "checkbox", checked: !!store.state.test });
    async function draw() {
      const signed = Drive.signedIn();
      const step = (n, done, on, titleText, detail, extra) => h("div", { class: "box", style: on ? "border-color:var(--blue)" : "" },
        h("div", { style: "display:flex;gap:12px" },
          h("span", { class: "stepdot" + (done ? " done" : on ? " on" : "") }, done ? "✓" : String(n)),
          h("div", { style: "flex:1" }, h("div", { style: "font-weight:600", text: titleText }), h("div", { class: "muted small", style: "margin-top:2px", text: detail }), extra || null)));
      const signButton = h("button", { class: "btn primary wide", style: "margin-top:10px", disabled: !configured, onclick: async () => {
        signButton.disabled = true;
        try { await Drive.ready(true); draw(); } catch (e) { status.className = "note warn"; status.textContent = e.message; signButton.disabled = false; }
      } }, "Sign in with Google");
      let joinPart = null;
      if (signed) {
        joinPart = h("div", { class: "muted small", style: "margin-top:6px", text: "Looking in your Google Drive…" });
        (async () => {
          try {
            const folder = await Drive.findFolder(folderName());
            if (!folder) { joinPart.textContent = "No “" + folderName() + "” folder in your Google Drive yet. Start sync on the laptop first (Maker Control Panel › Sync), then come back."; return; }
            const files = await Drive.cloud.list(folder);
            const devices = [];
            for (const f of files) { const p = E.parseName(f.name); if (p && p.kind === "dev") { try { devices.push(JSON.parse(await Drive.cloud.read(f.id))); } catch (e) { } } }
            const starter = devices.find(d => d.started);
            const name = h("input", { class: "text", value: localStorage.getItem("mv.phoneName") || guessPhoneName(), maxlength: "60", "aria-label": "Name this phone" });
            const use = h("button", { class: "btn primary wide", style: "margin-top:10px" }, "Use this library");
            use.addEventListener("click", async () => {
              use.disabled = true; use.textContent = "Getting your library…";
              try {
                localStorage.setItem("mv.phoneName", name.value.trim() || "Phone");
                const test = !!store.state.test;
                await E.join(store, Drive.cloud, folder, name.value.trim() || "Phone", saveNow);
                store.state.test = test; await saveNow();
                setSync("synced");
                toast("Ready");
                history.replaceState(null, "", location.pathname + location.search + "#/home"); render();
              } catch (e) { status.className = "note warn"; status.textContent = e.message; use.disabled = false; use.textContent = "Use this library"; }
            });
            joinPart.replaceChildren(
              h("div", { text: "Found: started by " + (starter ? starter.name : "your laptop") + " · " + plural(devices.length, "device") }),
              h("label", { class: "field", style: "margin-top:10px" }, h("span", { text: "Name this phone" }), name), use);
          } catch (e) {
            if (!e.signIn) { joinPart.textContent = e.message; return; }
            const again = h("button", { class: "btn primary wide", style: "margin-top:10px", onclick: async () => {
              again.disabled = true;
              try { localStorage.removeItem("mv.consent"); await Drive.ready(true); draw(); } catch (x) { status.className = "note warn"; status.textContent = x.message; again.disabled = false; }
            } }, "Sign in with Google");
            joinPart.replaceChildren(h("div", { text: e.message }), again);
          }
        })();
      }
      steps.replaceChildren(
        step(1, signed, !signed, "Sign in with Google", signed ? "Signed in" + (Drive.email ? " as " + Drive.email : "") : "Your password goes only to Google.",
          signed ? null : configured ? signButton : h("div", { class: "note warn", style: "margin:8px 0 0", text: "Maker Control Panel Mobile isn't connected to Google yet. This is done once, during the Google setup on the laptop." })),
        step(2, false, signed, "Open your MakerVault Sync", signed ? "" : "After signing in", joinPart),
        step(3, false, false, "Install on your home screen", "Opens full screen like an app, with its own icon. Chrome: ⋮ › Add to Home screen (or Install app). iPhone Safari: Share › Add to Home Screen."));
    }
    testBox.addEventListener("change", () => { store.state.test = testBox.checked; draw(); });
    screen(h("div", { class: "hero" }, h("img", { src: "icon-192.png", alt: "", width: "64", height: "64" }),
        h("div", { class: "brand" }, "Maker", h("span", { text: "Vault" }), " Mobile"), h("div", { class: "muted", text: "Your workshop on your phone, at home or away." })),
      h("main", null, status, steps,
        h("label", { class: "check", style: "margin-top:4px" }, testBox, "Use the test library (“MakerVault Sync (test library)”)"),
        h("div", { class: "muted small", style: "margin-top:16px;text-align:center", text: "The address starts with https://, so the live camera and NFC can work." })));
    draw();
  }
  function guessPhoneName() {
    const ua = navigator.userAgent || "";
    const m = /;\s*(Pixel[^;)]*|SM-[^;)]*)[;)]/.exec(ua);
    return m ? m[1].trim().replace(/ Build.*/, "") : /iPhone/.test(ua) ? "iPhone" : "Phone";
  }

  // ------------------------------------------------------------------ home ("Workshop today")
  async function homeScreen() {
    const [fil, sup, tp, pr, mach] = await Promise.all([api("/api/filament"), api("/api/supplies"), api("/api/toprint"), loadProjects(true), api("/api/machines")]);
    const dueList = mach.machines.flatMap(m => m.reminders.filter(r => r.due).map(r => Object.assign({ machineName: m.name }, r)));
    const low = fil.filaments.filter(f => f.low).map(f => ({ hex: f.hex, name: f.name + " " + f.material, sub: "open roll · " + gText((f.open.filter(o => o.grams !== null).sort((a, b) => a.grams - b.grams)[0] || { grams: null }).grams) + " left", tag: "Low", go: "#/filament/" + f.id }))
      .concat(sup.items.filter(x => x.out || x.low).map(x => ({ hex: null, name: x.name, sub: [(sup.drawers.find(d => d.id === x.drawer) || {}).name || "Unsorted", x.quantity + " left"].join(" · "), tag: x.out ? "Out" : "Low", go: x.drawer ? "#/drawer/" + x.drawer : "#/drawer/unsorted" })));
    const tile = (icon2, label, go2) => h("button", { class: "htile", onclick: () => go(go2) }, icon(icon2, "#8CC4FF"), h("span", { text: label }));
    const recent = pr.projects.filter(p => !p.demo).slice().sort((a, b) => (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0)).slice(0, 3);
    const next = tp.items[0];
    const nextNeed = next ? next.lines.reduce((s, l) => s + l.grams, 0) : 0;
    const nextHave = next && next.lines[0] && next.lines[0].filament ? (tp.needed.find(n => n.name.startsWith((fil.filaments.find(f => f.id === next.lines[0].filament) || {}).name || "\u0000")) || {}).have : null;
    const d = new Date();
    screen(header("Maker Control Panel", d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }), { right: conn(), brand: true }),
      h("main", null,
        store.state.removed ? h("div", { class: "note warn", text: "This phone was removed from sync on another device. More › Set up again." }) : null,
        CHECK().homeTile(), // Stage 29
        // Stage 14 (board 1A): Projects on the home screen, with the most recently changed ones.
        // Stage 15 (board 5): a Machines tile (amber when something is due) and the due reminders with Done today.
        h("div", { class: "htiles three" }, tile("grid", "Projects · " + pr.projects.length, "#/projects"), tile("log", "Log a print", "#/log"), tile("list", "To print · " + tp.items.length, "#/toprint"),
          machinesTile(mach), tile("tag", "Tap a tag", "#/nfc"), tile("supplies", "Supplies", "#/supplies")),
        dueList.length ? h("div", { class: "box duebox" }, h("div", { class: "duetitle", text: "Maintenance due" }),
          ...dueList.slice(0, 4).map(r => h("div", { class: "duerow" }, h("div", { class: "mid" }, h("div", { text: r.name }), h("div", { class: "small", style: "color:var(--soft)", text: r.machineName + " · " + r.dueText.toLowerCase() })),
            h("button", { class: "btn primary small", onclick: e => doneToday(r, e.currentTarget, () => render()) }, "Done today"))),
          dueList.length > 4 ? h("a", { href: "#/machines", class: "small", text: "All " + dueList.length + " on Machines" }) : null) : null,
        h("div", { class: "box" }, h("div", { style: "display:flex;align-items:center;margin-bottom:4px" }, h("div", { style: "flex:1;font-weight:600", text: "Recent projects" }), h("a", { href: "#/projects", class: "small", text: pr.projects.length ? "All " + pr.projects.length : "Projects" })),
          recent.length ? h("div", { class: "rows" }, recent.map(p => h("button", { class: "lrow", onclick: () => go("#/project/" + p.id) }, h("span", { class: "pthumb" }, icon("grid", "#8CC4FF")),
            h("span", { class: "mid" }, h("span", { class: "n", text: p.name }), h("span", { class: "s", text: [p.kind, p.status].filter(Boolean).join(" · ") }))))) : h("div", { class: "muted", style: "margin-top:6px", text: "No projects yet. Add them on the laptop." })),
        h("div", { class: "box" }, h("div", { style: "display:flex;align-items:center" }, h("div", { style: "flex:1;font-weight:600", text: "Low or out" }), h("a", { href: "#/shopping", class: "small", text: "See all" })),
          low.length ? h("div", { class: "rows", style: "margin-top:4px" }, low.slice(0, 6).map(x => h("button", { class: "lrow", onclick: () => go(x.go) }, x.hex ? swatch(x.hex) : h("span", { class: "sw grey" }),
            h("span", { class: "mid" }, h("span", { class: "n", text: x.name }), h("span", { class: "s", text: x.sub })), h("span", { class: "pill low", text: x.tag })))) : h("div", { class: "muted", style: "margin-top:6px", text: "Nothing is low. 👍" })),
        next ? h("button", { class: "box nextbox", onclick: () => go("#/toprint") }, h("div", { style: "font-weight:600;margin-bottom:4px", text: "Next on To print" }),
          h("div", { style: "color:var(--soft)", text: [next.title + (next.copies > 1 ? " ×" + next.copies : ""), next.machine].filter(Boolean).join(" · ") }),
          nextNeed ? h("div", { class: "muted small", style: "margin-top:2px", text: "needs " + Math.round(nextNeed) + " g" + (nextHave != null ? " · you have " + Math.round(nextHave) + " g" : "") }) : null) : null),
      tabs("home"));
  }

  // ------------------------------------------------------------------ Stage 15: machines, loaded filament, maintenance
  function machinesTile(mach) {
    const b = h("button", { class: "htile" + (mach.due ? " due" : ""), onclick: () => go("#/machines") }, icon("printer", mach.due ? "#FFC266" : "#8CC4FF"),
      h("span", { text: "Machines · " + (mach.due ? mach.due + " due" : mach.machines.length) }));
    return b;
  }
  async function doneToday(r, button, after) {
    if (button) button.disabled = true;
    try {
      const res = await api("/api/maintenance/" + r.id + "/done", {});
      toast(res.notes.length ? res.notes[0] : "Done: " + r.name);
      if (after) after(res);
    } catch (e) { if (button) button.disabled = false; toast(e.message, true); }
  }
  function slotSquares(m) {
    return h("div", { class: "slotsq" }, ...m.slots.map(s => {
      const sq = h("span", { class: "sq" + (s.filament ? "" : " empty"), title: s.label + ": " + (s.filament ? s.filament.name + " " + s.filament.material : "empty"), text: s.label.replace(/^[LR] /, "") });
      if (s.filament) { sq.style.background = hex(s.filament.hex); sq.style.color = dark(s.filament.hex) ? "#E8ECF1" : "#111418"; }
      return sq;
    }));
  }
  function dark(color) { const c = hex(color); const n = i => parseInt(c.substr(i, 2), 16); return (n(1) * 299 + n(3) * 587 + n(5) * 114) / 1000 < 110; }
  function machineSub(m) {
    const first = m.reminders[0];
    if (m.due) { const d = m.reminders.find(r => r.due); return d.name + " · " + d.dueText.toLowerCase(); }
    if (first) return first.name + " · " + first.dueText;
    return m.month.prints ? plural(m.month.prints, "print") + " this month" : "No prints logged yet";
  }
  async function machinesScreen() {
    const data = await api("/api/machines");
    const cards = data.machines.map(m => h("button", { class: "box mcard" + (m.due ? " due" : ""), onclick: () => go("#/machine/" + m.id) },
      h("div", { class: "mhead" }, h("span", { class: "mname", text: m.name }), h("span", { class: m.due ? "pill low" : "pill ok", text: m.due ? m.due + " due" : "OK" })),
      m.slots.length ? slotSquares(m) : null,
      h("div", { class: "muted small", text: machineSub(m) })));
    screen(header("Machines", plural(data.machines.length, "machine") + (data.due ? " · " + plural(data.due, "reminder") + " due" : ""), { back: "#/home" }), h("main", null,
      cards.length ? h("div", null, cards) : h("div", { class: "note", text: "No machines yet. On the laptop: Machines › Add my printers…" }),
      cards.length ? h("div", { class: "muted small", style: "padding:0 4px", text: "Coloured squares are what's loaded in each slot. Tap a printer to swap a spool or tick off maintenance." }) : null), tabs("home"));
  }
  // Stage 23: each slot says how it was last set ("Tapped" / "By hand" / "Printer"), stickers on slots open "What's in
  // <slot> now?" already listening for the spool's tag, and a tap shows what's loaded with Undo.
  function setChip(s) {
    if (!s.set) return null;
    const words = { tag: "Tapped", hand: "By hand", printer: "Printer" }[s.set.how];
    return words ? h("span", { class: "pill" + (s.set.how === "printer" ? " grey" : ""), text: words }) : null;
  }
  function setNote(s) {
    if (!s.set) return "";
    const d = new Date(s.set.utc), today = new Date().toDateString() === d.toDateString();
    const when = today ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" });
    return ({ tag: "tapped ", hand: "set by hand ", printer: "from the printer " })[s.set.how] + (today ? "today " : "") + when;
  }
  let machineListen = null;
  function stopMachineListen() { if (machineListen) { machineListen(); machineListen = null; } }
  async function machineScreen(id, openSlot) {
    const [{ machine: m }, fil] = await Promise.all([api("/api/machine/" + id), loadFilament(true)]);
    const slotRows = m.slots.map(s => h("div", { class: "slotrow" },
      h("span", { class: "slabel", text: s.label }), s.filament ? swatch(s.filament.hex) : h("span", { class: "sw grey" }),
      h("span", { class: "mid" }, h("span", { class: "n", text: s.filament ? s.filament.name + " " + s.filament.material : "(empty)", style: s.filament ? "" : "color:var(--muted)" }),
        s.set ? h("span", { class: "s", text: setNote(s) }) : null),
      setChip(s),
      h("button", { class: "btn small", "aria-label": "Change " + s.label, onclick: () => slotSheet(m, s, fil.filaments) }, "Change")));
    const remRows = m.reminders.map(r => h("div", { class: "duerow" },
      h("div", { class: "mid" }, h("div", { text: r.name }), h("div", { class: "small", style: "color:" + (r.due ? "var(--low)" : r.soon ? "var(--soft)" : "var(--muted)"), text: (r.due ? r.dueText.toLowerCase() : r.dueText) + " · " + r.everyText + (r.supply ? " · uses " + r.supplyCount + " × " + r.supply : "") })),
      h("button", { class: "btn small" + (r.due ? " primary" : ""), onclick: e => doneToday(r, e.currentTarget, () => render()) }, "Done today")));
    const stickers = m.slots.filter(s => s.sticker).length;
    screen(header(m.name, [m.kind, m.details].filter(Boolean).join(" · "), { back: "#/machines" }), h("main", null,
      h("div", { class: "box" }, h("h2", { text: "Loaded filament" }), slotRows.length ? h("div", null, slotRows) : h("div", { class: "muted", text: "This machine has no filament slots. Add them on the laptop (⋯ › Edit)." }),
        slotRows.length ? h("button", { class: "btn wide", style: "margin-top:10px", onclick: () => go("#/slottags/" + m.id) }, stickers ? "Slot tags · " + stickers + " of " + m.slots.length + " · set up more…" : "Set up slot tags…") : null,
        stickers && "NDEFReader" in window ? h("div", { class: "muted small", style: "margin-top:8px", text: "Tap a slot's sticker any time to change what's in it." }) : null),
      h("div", { class: "box" }, h("h2", { text: "Maintenance" }), remRows.length ? h("div", null, remRows) : h("div", { class: "muted", text: "No reminders yet." }),
        h("div", { class: "muted small", style: "margin-top:8px", text: "Add or change reminders on the laptop (Machines › ⋯ › Maintenance…)." })),
      m.month.prints ? h("div", { class: "muted small", style: "padding:0 4px", text: plural(m.month.prints, "print") + " this month · " + m.month.hours + " print hours" }) : null), tabs("home"));
    // While this screen is open, tapping a slot's sticker opens its sheet with no "Open link" prompt (once NFC is allowed).
    stopMachineListen();
    if (stickers && "NDEFReader" in window && localStorage.getItem("mv.nfcScanOk") === "1")
      machineListen = listenTags(code => { if (!document.querySelector(".sheet-back")) slotTagTapped(code); });
    if (openSlot != null) { const s = m.slots.find(x => x.slot === openSlot); if (s) slotSheet(m, s, fil.filaments); }
  }
  async function slotTagTapped(code) {
    try {
      const r = await api("/api/lookup?code=" + encodeURIComponent(code));
      if (r.found && r.via === "slot") { go("#/machine/" + r.machine + "/slot/" + r.slot); return true; }
      if (r.found && r.filament) toast("That's a spool. Tap the slot's sticker first.", true);
      return false;
    } catch (e) { toast(e.message, true); return false; }
  }
  async function putInSlot(m, s, filamentId, open, how) {
    const r = await api("/api/machine/" + m.id + "/slot", { slot: s.slot, filament: filamentId, open, how: how || "hand" });
    const now = r.machine.slots.find(x => x.slot === s.slot);
    state.filament = null;
    if (how === "tag") doneCard(r.machine, now, r.before, r.opened);
    else toast(now && now.filament ? s.label + ": " + now.filament.name + " " + now.filament.material + (r.opened ? " · opened a new roll" : "") : s.label + " is empty");
    return r;
  }
  // Board 5: what's in the slot now, with Undo and Tap next slot.
  function doneCard(m, s, before, opened) {
    document.querySelectorAll(".donecard").forEach(x => x.remove());
    if (!s) return;
    const f = s.filament;
    const card = h("div", { class: "donecard", role: "status" },
      h("div", { style: "display:flex;align-items:center;gap:12px" }, h("span", { class: "donetick" }, icon("check", "#fff", "2.5")),
        h("div", { style: "min-width:0" }, h("div", { style: "font-weight:600;font-size:15px", text: s.label + " now: " + (f ? f.name + " " + f.material : "empty") }),
          h("div", { class: "small", style: "color:var(--soft)", text: (f ? (f.open ? (f.grams != null ? gText(f.grams) + " left · " : "") : "unopened · ") : "") + (opened ? "opened a new roll · " : "") + "confirmed by your tap" }))),
      h("div", { class: "small", style: "color:var(--soft);margin-top:8px", text: "Your tap wins if the printer ever reports something else for this slot." }),
      h("div", { class: "btns", style: "margin-top:10px" },
        h("button", { class: "btn", onclick: async () => { card.remove(); try { await api("/api/machine/" + m.id + "/slot-undo", { slot: s.slot, before }); toast("Undone"); render(); } catch (e) { toast(e.message, true); } } }, "Undo"),
        h("button", { class: "btn primary", onclick: () => { card.remove(); nextSlotSheet(m); } }, "Tap next slot")));
    document.body.append(card);
    setTimeout(() => card.remove(), 20000);
  }
  // "Tap next slot": listen for any slot's sticker (a short sheet), then that slot's sheet opens listening for its spool.
  function nextSlotSheet(m) {
    let stop = () => { };
    const close = () => { stop(); back.remove(); };
    const back = h("div", { class: "sheet-back", onclick: e => { if (e.target === back) close(); } },
      h("div", { class: "sheet", role: "dialog", "aria-label": "Tap the next slot" },
        h("div", { class: "listenbox" }, h("span", { class: "listenring" }, icon("tag", "#8CC4FF", "2")),
          h("div", null, h("div", { style: "font-weight:600;font-size:15px", text: "Listening… tap the next slot's sticker" }), h("div", { class: "small", style: "color:var(--soft)", text: "Then tap the spool's tag." }))),
        h("div", { class: "btns" }, h("button", { class: "btn ghost", onclick: close }, "Done"))));
    back.close = close;
    document.body.append(back);
    stop = listenTags(async code => { if (await slotTagTapped(code)) close(); }, st => { if (st === "ready") localStorage.setItem("mv.nfcScanOk", "1"); });
  }
  function slotSheet(m, s, filaments) {
    let stopListen = () => { };
    const close = () => { stopListen(); back.remove(); };
    const openBox = h("input", { type: "checkbox", checked: localStorage.getItem("mv.slotOpen") !== "0" });
    openBox.addEventListener("change", () => localStorage.setItem("mv.slotOpen", openBox.checked ? "1" : "0"));
    const list = h("div", { class: "rows slotpick" });
    const draw = words => {
      const w = words.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = favFirst(filaments.filter(f => f.total > 0 || (s.filament && s.filament.id === f.id)).filter(f => w.every(x => (f.name + " " + f.material + " " + f.colour).toLowerCase().includes(x)))).slice(0, 40);
      list.replaceChildren(...shown.map(f => h("button", { class: "lrow", onclick: async () => { try { close(); await putInSlot(m, s, f.id, openBox.checked, "hand"); render(); } catch (e) { toast(e.message, true); } } },
        swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: star(f) + f.name + " " + f.material }), h("span", { class: "s", text: rollsText(f) })))));
      if (!shown.length) list.replaceChildren(h("div", { class: "muted small", style: "padding:8px 0", text: "No rolls match." }));
    };
    const pick = (hash) => { state.slotPick = { machine: m.id, machineName: m.name, slot: s.slot, label: s.label, open: openBox.checked }; close(); go(hash); };
    // Board 2: already listening for the spool's tag (Android Chrome), or pick by hand below.
    const nfc = "NDEFReader" in window;
    const listenWords = h("div", { style: "font-weight:600;font-size:15px", text: "Listening… tap the spool's tag" });
    const listenSub = h("div", { class: "small", style: "color:var(--soft)", text: "NFC sticker, or a Bambu / reused RFID tag" });
    const startBtn = h("button", { class: "btn small primary", style: "display:none" }, "Start");
    const listenBox = nfc ? h("div", { class: "listenbox" }, h("span", { class: "listenring" }, icon("tag", "#8CC4FF", "2")), h("div", { style: "flex:1" }, listenWords, listenSub), startBtn) : null;
    async function onTag(code) {
      try {
        const r = await api("/api/lookup?code=" + encodeURIComponent(code));
        if (r.found && r.via === "slot") { close(); go("#/machine/" + r.machine + "/slot/" + r.slot); return; }
        if (r.found && r.filament) { close(); await putInSlot(m, s, r.filament.id, openBox.checked, "tag"); render(); return; }
        if (r.found && r.supply) { toast("That tag is on a supply (" + r.supply.name + "), not a spool.", true); return; }
        if (r.freeSet) { toast("Tag set #" + r.freeSet.number + " isn't on a roll yet. Pick the roll below; teach the set later.", true); return; }
        toast("New tag: pick its roll below. Teach the tag later from Tap a tag.", true);
      } catch (e) { toast(e.message, true); }
    }
    function startListening() {
      stopListen();
      stopListen = listenTags(onTag, st => {
        if (st === "ready") { localStorage.setItem("mv.nfcScanOk", "1"); startBtn.style.display = "none"; listenWords.textContent = "Listening… tap the spool's tag"; }
        if (st === "error") { listenWords.textContent = "Tap Start to listen for the spool's tag"; startBtn.style.display = ""; }
      });
    }
    startBtn.addEventListener("click", startListening);
    const back = h("div", { class: "sheet-back", onclick: e => { if (e.target === back) close(); } },
      h("div", { class: "sheet", role: "dialog", "aria-label": "What's in " + s.label + " now?" },
        h("div", { style: "display:flex;align-items:flex-start;gap:10px" },
          h("div", { style: "flex:1" }, h("h3", { text: "What's in " + s.label + " now?", style: "margin-bottom:2px" }),
            h("div", { class: "muted small", style: "margin-bottom:12px", text: m.name + (s.filament ? " · now: " + s.filament.name + " " + s.filament.material : " · empty now") })),
          s.sticker ? h("span", { class: "pill", text: "Slot tag" }) : null),
        listenBox,
        h("div", { class: "btns" }, h("button", { class: "btn" + (nfc ? "" : " primary"), onclick: () => pick("#/scan") }, "Scan the spool")),
        h("div", { class: "muted small", style: "margin:12px 0 6px", text: "Or pick it yourself" }),
        searchBox("Search: PETG black…", "", draw), list,
        h("label", { class: "check" }, openBox, "An unopened roll? Mark it opened"),
        s.filament ? h("button", { class: "btn wide", style: "margin-bottom:8px", onclick: () => { close(); moveSheet(m, s, s.filament); } }, "Move " + s.filament.name + " to another slot or machine…") : null,
        h("div", { class: "btns" }, h("button", { class: "btn", onclick: async () => { try { close(); await putInSlot(m, s, null, false, "hand"); render(); } catch (e) { toast(e.message, true); } } }, "Empty"), h("button", { class: "btn ghost", onclick: close }, "Cancel"))));
    back.close = close;
    draw("");
    document.body.append(back);
    if (nfc && (localStorage.getItem("mv.nfcScanOk") === "1" || localStorage.getItem("mv.nfcOk") === "1")) startListening();
    else if (nfc) { listenWords.textContent = "Tap Start to listen for the spool's tag"; startBtn.style.display = ""; }
  }
  // A spool found by the camera or an NFC tap while a slot is waiting (from "What's in A3 now?"): load it and go back.
  async function slotFound(r) {
    const p = state.slotPick;
    if (!p || !r || !r.found) return false;
    if (r.via === "slot") { state.slotPick = null; stopCamera(); stopNfc(); go("#/machine/" + r.machine + "/slot/" + r.slot); return true; }
    if (!r.filament) return false;
    state.slotPick = null;
    stopCamera(); stopNfc();
    go("#/machine/" + p.machine);
    await putInSlot({ id: p.machine }, { slot: p.slot, label: p.label }, r.filament.id, p.open, "tag");
    render();
    return true;
  }

  // ------------------------------------------------------------------ Stage 23: set up slot tags (board 1)
  async function slotTagsScreen(id) {
    const { machine: m } = await api("/api/machine/" + id);
    const nfc = "NDEFReader" in window;
    let at = m.slots.findIndex(s => !s.sticker); if (at < 0) at = 0;
    let abort = null, running = false;
    const listBox = h("div", { class: "rows" });
    const prompt = h("div", { class: "nfcwords" });
    const sub = h("div", { class: "muted small", style: "text-align:center" });
    const ring = h("div", { class: "nfcring" + (nfc ? " on" : "") }, h("div", null, icon("tag", "#8CC4FF", "2")));
    const startBtn = h("button", { class: "btn primary wide", disabled: !nfc }, "Start");
    const skipBtn = h("button", { class: "btn" }, "Skip this slot");
    const doneBtn = h("button", { class: "btn ghost" }, "Finish later");
    function drawList() {
      listBox.replaceChildren(...m.slots.map((s, i) => h("div", { class: "slotrow" + (i === at ? " on" : "") },
        h("span", { class: "slabel", text: s.label }), h("span", { class: "mid", text: s.sticker ? "Sticker on ✓" : i === at ? "Next" : "No sticker yet", style: s.sticker ? "color:var(--ok)" : "color:var(--muted)" }),
        s.sticker ? h("button", { class: "btn small ghost", onclick: async () => { await api("/api/slot-tag/forget", { code: s.sticker }); s.sticker = null; drawList(); } }, "Forget") : null,
        h("button", { class: "btn small", onclick: () => { if (abort) abort.abort(); running = false; lastDone = ""; at = i; drawPrompt(); drawList(); } }, s.sticker ? "Redo" : "This one"))));
    }
    let lastDone = "";
    function drawPrompt() {
      const s = m.slots[at];
      prompt.textContent = !nfc ? "Writing stickers needs Android + Chrome." : running && s ? "Tap the sticker on slot " + s.label : lastDone && !running ? lastDone + " done ✓" : s ? "Next: slot " + s.label : "All done";
      sub.textContent = !nfc ? "Use the phone app on your Pixel to set up slot tags."
        : running ? "Hold the back of the phone to the sticker. It gets a link that opens this slot."
        : s ? (lastDone ? "Lift the phone away from that sticker. Then tap “Write " + s.label + "” and hold the phone to " + s.label + "'s sticker." : "Tap Start, then hold the phone to the sticker on " + s.label + ".")
        : "Every slot has a sticker. Tap Finish later to go back.";
      startBtn.textContent = s ? (lastDone ? "Write " + s.label : "Start") : "Done";
      startBtn.disabled = !nfc || running;
    }
    async function writeNext() {
      if (abort) abort.abort();
      const s = m.slots[at];
      if (!s) { running = false; toast("Slot tags done"); go("#/machine/" + m.id); return; }
      running = true; drawPrompt();
      const bytes = new Uint8Array(5); crypto.getRandomValues(bytes);
      const short = "s-" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
      abort = new AbortController();
      try {
        await new window.NDEFReader().write({ records: [{ recordType: "url", data: tagLink(short) }] }, { signal: abort.signal });
        localStorage.setItem("mv.nfcOk", "1");
        const r = await api("/api/slot-tag", { code: "NFC:" + short, machine: m.id, slot: s.slot });
        Object.assign(m, r.machine);
        if (navigator.vibrate) navigator.vibrate(40);
        toast(s.label + " sticker done");
        const next = m.slots.findIndex((x, i) => i > at && !x.sticker);
        at = next < 0 ? m.slots.length : next;
        drawList();
        // Stage 23 fix (Mike's test 2026-12-08): never chain to the next slot by itself; the same sticker was still against
        // the phone and got written onto every slot in turn. Stop, and let him move to the next sticker and tap Write.
        running = false; abort = null; lastDone = s.label;
        drawPrompt();
        if (at >= m.slots.length) toast("Slot tags done");
      } catch (e) {
        if (e.name === "AbortError") return;
        running = false; drawPrompt();
        toast(e.name === "NotAllowedError" ? "Allow NFC for Maker Control Panel Mobile, then tap Start." : "Couldn't write the sticker: " + (e.message || e), true);
      }
    }
    startBtn.addEventListener("click", () => { if (!m.slots[at]) { go("#/machine/" + m.id); return; } writeNext(); });
    skipBtn.addEventListener("click", () => { if (abort) abort.abort(); running = false; lastDone = ""; at = Math.min(m.slots.length, at + 1); drawList(); drawPrompt(); });
    doneBtn.addEventListener("click", () => { if (abort) abort.abort(); go("#/machine/" + m.id); });
    drawList(); drawPrompt();
    screen(header("Set up slot tags", m.name, { back: "#/machine/" + m.id }), h("main", null,
      h("div", { class: "note blue", text: "Stick an NFC sticker on each slot. The phone writes a link onto it: tapping it later opens “What's in this slot now?”, listening for the spool's tag. Stickers can be redone any time." }),
      ring, prompt, sub, h("div", { style: "height:8px" }), startBtn,
      h("div", { class: "btns", style: "margin-top:8px" }, skipBtn, doneBtn),
      h("div", { class: "box", style: "margin-top:12px" }, h("h2", { text: "Slots" }), listBox)), tabs("home"));
    state.stopSlotWrite = () => { if (abort) abort.abort(); };
  }

  // ------------------------------------------------------------------ live camera (no photos saved)
  let liveStream = null, liveLoop = 0;
  function stopCamera() { cancelAnimationFrame(liveLoop); liveLoop = 0; if (liveStream) { liveStream.getTracks().forEach(t => t.stop()); liveStream = null; } }
  async function liveScanScreen() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { location.hash = "#/scan-photo"; return; }
    let mode = "each";
    const counted = new Map();
    const video = h("video", { playsinline: true, muted: true, autoplay: true, "aria-label": "Camera" });
    video.setAttribute("playsinline", ""); video.muted = true;
    const box = h("div", { class: "livebox" });
    const status = h("div", { class: "livehint", text: "Starting the camera…" });
    const sheet = h("div", { class: "livesheet hidden" });
    const modes = h("div", { class: "livemodes" });
    const light = h("button", { class: "round", "aria-label": "Light", onclick: async () => {
      try { const track = liveStream && liveStream.getVideoTracks()[0]; const on = !light.classList.contains("on"); await track.applyConstraints({ advanced: [{ torch: on }] }); light.classList.toggle("on", on); }
      catch (e) { toast("This phone's browser can't turn the light on here.", true); }
    } }, icon("light", "#E8ECF1"));
    function drawModes() {
      modes.replaceChildren(
        h("button", { class: mode === "each" ? "on" : "", onclick: () => { mode = "each"; drawModes(); } }, "Open each one"),
        h("button", { class: mode === "count" ? "on" : "", onclick: () => { mode = "count"; drawModes(); drawCount(); } }, "Count many"));
    }
    function drawCount() {
      if (mode !== "count") return;
      sheet.className = "livesheet";
      sheet.replaceChildren(h("div", { style: "font-weight:600;margin-bottom:6px", text: counted.size ? "Counted" : "Point at codes one after another" }),
        ...[...counted.values()].map(x => x.supply
          // Stage 14: counted supplies can go into stock in one go ("scan 6 bags of magnets → +6").
          ? h("div", { class: "lrow" }, h("span", { class: "sw grey" }), h("span", { class: "mid" }, h("span", { class: "n", text: x.name }), h("span", { class: "s", text: x.added ? "+" + x.added + " added · " + x.supply.quantity + " in stock" : SUP().subText(x.supply) })),
              x.n ? h("button", { class: "pill", style: "min-height:32px", onclick: async () => { try { await SUP().addCounted(x.supply, x.n); x.added = (x.added || 0) + x.n; x.n = 0; drawCount(); } catch (e) { toast(e.message, true); } } }, "Add " + x.n + " to stock") : h("span", { class: "pill ok", text: "Added" }))
          : h("button", { class: "lrow", onclick: () => { stopCamera(); go(x.go); } }, x.hex ? swatch(x.hex) : h("span", { class: "sw grey" }), h("span", { class: "mid" }, h("span", { class: "n", text: x.name })), h("span", { class: "pill", text: "×" + x.n }))));
    }
    let last = "", lastAt = 0, busy = false;
    async function found(text) {
      const nowMs = Date.now();
      if (busy || (text === last && nowMs - lastAt < 2500)) return;
      last = text; lastAt = nowMs; busy = true;
      try {
        if (navigator.vibrate) navigator.vibrate(30);
        const r = await api("/api/lookup?code=" + encodeURIComponent(text));
        if (mode === "each" && await slotFound(r)) return;
        const drawer = r.drawer ? (await api("/api/supplies")).drawers.find(d => d.id === r.drawer) : null;
        const label = r.found && r.supply ? { name: r.supply.name, hex: null, go: "#/supply/" + r.supply.id, sub: SUP().subText(r.supply), supply: r.supply }
          : r.found ? { name: r.filament.name + " " + r.filament.material, hex: r.filament.hex, go: "#/filament/" + r.filament.id, sub: (r.via === "label" ? "QR label" : "Barcode") + " · " + rollsText(r.filament) }
          : drawer ? { name: drawer.name, hex: null, go: "#/drawer/" + drawer.id, sub: plural(drawer.count, "item") + (drawer.note ? " · " + drawer.note : "") }
          : r.label ? { name: r.message, hex: null, go: null, sub: "" } : { name: "New code " + r.code, hex: null, go: "#/learn/" + encodeURIComponent(r.code), sub: "Not known yet · tap to teach it" };
        if (mode === "count") { const k = label.go || text; const c = counted.get(k) || Object.assign({ n: 0 }, label); c.n++; counted.set(k, c); drawCount(); return; }
        sheet.className = "livesheet";
        if (label.supply) { sheet.replaceChildren(SUP().foundCard(label.supply, { sheet: true, leave: stopCamera, next: () => { sheet.className = "livesheet hidden"; last = ""; } })); return; }
        sheet.replaceChildren(
          h("div", { style: "display:flex;align-items:center;gap:10px" }, label.hex ? swatch(label.hex) : icon(drawer ? "supplies" : "scan", "#8CC4FF"),
            h("div", { style: "flex:1;min-width:0" }, h("div", { class: "mid-name", style: "font-size:17px;font-weight:600", text: label.name }), label.sub ? h("div", { class: "muted small", text: label.sub }) : null),
            h("span", { class: "pill ok", text: r.found || drawer ? "Found" : "New" })),
          h("div", { class: "btns", style: "margin-top:12px" },
            label.go ? h("button", { class: "btn primary", onclick: () => { stopCamera(); go(label.go); } }, drawer ? "Open drawer" : r.found ? "Open it" : "Teach it") : null,
            h("button", { class: "btn", onclick: () => { sheet.className = "livesheet hidden"; last = ""; } }, "Scan next")));
      } catch (e) { toast(e.message, true); }
      finally { busy = false; }
    }
    screen(h("div", { class: "live" }, box,
      h("div", { class: "livetop" }, h("button", { class: "round", "aria-label": "Close", onclick: () => { const p = state.slotPick; state.slotPick = null; stopCamera(); go(p ? "#/machine/" + p.machine : "#/home"); } }, "×"), h("div", { class: "livetitle", text: state.slotPick ? "Spool for " + state.slotPick.label : "Live camera" }), light),
      h("div", { class: "liveframe" }), status, modes, sheet,
      h("div", { class: "livelinks" }, h("button", { class: "linkish", onclick: () => { stopCamera(); go("#/scan-photo"); } }, "Use a photo instead"))));
    drawModes();
    box.append(video);
    try {
      liveStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      video.srcObject = liveStream;
      await video.play();
    } catch (e) {
      status.textContent = e && e.name === "NotAllowedError" ? "Maker Control Panel Mobile needs the camera. Allow it in the address bar (🔒 › Permissions), or use a photo instead." : "The camera couldn't start: " + (e.message || e);
      return;
    }
    status.textContent = "Reads as soon as it's in the frame. No photo needed.";
    let detector = null;
    if ("BarcodeDetector" in window) {
      try { detector = new window.BarcodeDetector({ formats: ["qr_code", "ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "data_matrix", "itf"] }); } catch (e) { detector = null; }
    }
    const canvas = document.createElement("canvas");
    let tick = 0;
    const step = async () => {
      if (!liveStream) return;
      tick++;
      if (!busy && video.readyState >= 2 && tick % (detector ? 4 : 10) === 0) {
        try {
          if (detector) {
            const codes = await detector.detect(video);
            if (codes.length) await found(codes[0].rawValue);
          } else if (window.ZXing) {
            const w = Math.min(960, video.videoWidth), hh = Math.round(video.videoHeight * w / video.videoWidth);
            canvas.width = w; canvas.height = hh;
            canvas.getContext("2d", { willReadFrequently: true }).drawImage(video, 0, 0, w, hh);
            const Z = window.ZXing;
            try { const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))); const text = reader().decode(bmp).getText(); if (text) await found(text); }
            catch (e) { } finally { reader().reset(); }
          }
        } catch (e) { }
      }
      if (liveStream) liveLoop = requestAnimationFrame(step);
    };
    liveLoop = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ NFC inside the app (Android Chrome)
  let nfcReader = null, nfcAbort = null;
  function stopNfc() { if (nfcAbort) { nfcAbort.abort(); nfcAbort = null; } nfcReader = null; }
  function tagCodeFrom(text) {
    const m = /#\/tag\/([0-9a-z-]{4,60})/i.exec(text || "");
    return m ? m[1] : /^[0-9a-z-]{4,40}$/i.test(text || "") ? text : null;
  }
  async function nfcReadScreen() {
    const supported = "NDEFReader" in window;
    const keep = h("input", { type: "checkbox", checked: localStorage.getItem("mv.keepListening") !== "0" });
    keep.addEventListener("change", () => localStorage.setItem("mv.keepListening", keep.checked ? "1" : "0"));
    const ring = h("div", { class: "nfcring" + (supported ? " on" : "") }, h("div", null, icon("tag", "#8CC4FF", "2")));
    const words = h("div", { class: "nfcwords", text: supported ? "Tap Start, then hold the back of the phone to a spool." : "This browser can't read NFC tags. Android + Chrome can; iPhone can't from a web page." });
    const sub = h("div", { class: "muted small", style: "text-align:center", text: supported ? "No “Open link” prompt while this screen is open." : "Tags still work: tapping one opens Maker Control Panel Mobile." });
    const card = h("div");
    const start = h("button", { class: "btn primary wide", disabled: !supported }, "Start listening");
    async function shown(code) {
      const lookupCode = /^f-([0-9a-f-]{36})$/i.test(code) ? "MVF1:" + code.slice(2) : "NFC:" + code.toLowerCase();
      try {
        const r = await api("/api/lookup?code=" + encodeURIComponent(lookupCode));
        if (navigator.vibrate) navigator.vibrate(40);
        if (await slotFound(r)) return;
        if (r.found && r.via === "slot") { stopNfc(); go("#/machine/" + r.machine + "/slot/" + r.slot); return; }
        if (!r.found) {
          if (r.label) { card.replaceChildren(h("div", { class: "note warn", text: r.message })); return; }
          if (r.freeSet) {
            card.replaceChildren(h("div", { class: "box", style: "border-color:var(--blue)" }, h("div", { style: "display:flex;align-items:center;gap:12px" }, h("span", { class: "setbadge big", text: String(r.freeSet.number) }),
              h("div", { style: "flex:1" }, h("div", { style: "font-weight:600", text: "Tag set #" + r.freeSet.number + " · free" }), h("div", { class: "muted small", text: "Came from " + r.freeSet.material + " · " + r.freeSet.colour + ". Not on a roll yet." }))),
              h("button", { class: "btn primary wide", style: "margin-top:10px", onclick: () => { stopNfc(); go("#/learn/" + encodeURIComponent(r.code) + "/move"); } }, "Put it on a roll…")));
            return;
          }
          card.replaceChildren(h("div", { class: "box", style: "border-color:var(--blue)" }, h("div", { style: "font-weight:600", text: "New tag " + code }), h("div", { class: "muted small", text: "Not on a roll yet." }),
            h("button", { class: "btn primary wide", style: "margin-top:10px", onclick: () => { stopNfc(); go("#/learn/" + encodeURIComponent(r.code)); } }, "Which roll is it on?")));
          return;
        }
        if (r.supply) { card.replaceChildren(SUP().foundCard(r.supply, { leave: stopNfc })); return; }
        if (!r.found && r.freeSet) return;
        // Stage 17: a tag on one roll shows that roll; a tag on an unopened roll offers to open it.
        const f = r.filament, first = r.via === "tag" ? (r.roll ? f.open.find(x => x.id === r.roll) : null) : f.open[0];
        card.replaceChildren(h("div", { class: "box", style: "border-color:var(--blue)" },
          h("div", { style: "display:flex;align-items:center;gap:12px" }, swatch(f.hex, "big"),
            h("div", { style: "flex:1;min-width:0" }, h("div", { style: "font-weight:600;font-size:15px", text: f.name + " " + f.material }),
              h("div", { class: "muted small", text: (first ? "open roll · " + gText(first.grams) + " left" : r.via === "tag" ? "an unopened roll" : f.unopened + " unopened") + " · " + (r.set ? "tag set #" + r.set.number : bambuTag(code) ? "Bambu spool tag" : "tag " + code) })),
            h("span", { class: "pill ok", text: "Just read" })),
          h("div", { class: "btns", style: "margin-top:12px" },
            h("button", { class: "btn primary", onclick: () => { stopNfc(); go("#/filament/" + f.id); } }, "Open roll"),
            first ? h("button", { class: "btn", onclick: () => gramsSheet(f, first, nf => { const now = nf.open.find(x => x.id === first.id); if (now && now.grams === 0) emptyFlow(nf, now, () => shown(code)); else shown(code); }) }, "Grams left…") : null,
            r.via === "tag" && !first && f.unopened ? h("button", { class: "btn", onclick: () => change(f.id, "/open-new", { tag: lookupCode }, () => { toast("Opened this roll"); shown(code); }) }, "Open this roll") : null),
          /^NFC:/.test(lookupCode) && (r.via === "barcode" || r.via === "tag") ? h("button", { class: "btn ghost wide", style: "margin-top:8px", onclick: () => { stopNfc(); go("#/learn/" + encodeURIComponent(lookupCode) + "/move"); } }, r.set ? "Re-teach: put set #" + r.set.number + " on another roll" : "Re-teach this tag") : null));
        if (!keep.checked) stopNfc();
      } catch (e) { toast(e.message, true); }
    }
    start.addEventListener("click", async () => {
      try {
        stopNfc();
        nfcAbort = new AbortController();
        nfcReader = new window.NDEFReader();
        await nfcReader.scan({ signal: nfcAbort.signal });
        words.textContent = "Ready. Hold the back of the phone to a spool.";
        localStorage.setItem("mv.nfcScanOk", "1");
        start.textContent = "Listening…"; start.disabled = true;
        nfcReader.onreadingerror = () => toast("That tag couldn't be read. Try again.", true);
        nfcReader.onreading = ev => {
          let code = null;
          for (const rec of ev.message.records) {
            try {
              if (rec.recordType === "url" || rec.recordType === "text" || rec.recordType === "absolute-url") code = code || tagCodeFrom(new TextDecoder().decode(rec.data));
            } catch (e) { }
          }
          if (!code && ev.serialNumber) code = ev.serialNumber.replace(/:/g, "").toLowerCase();
          if (code) shown(code);
        };
      } catch (e) {
        start.disabled = false;
        toast(e.name === "NotAllowedError" ? "Allow NFC for Maker Control Panel Mobile, and turn NFC on in the phone's settings." : "NFC couldn't start: " + (e.message || e), true);
      }
    });
    screen(header("Tap a tag", state.slotPick ? "Spool for " + state.slotPick.machineName + " · " + state.slotPick.label : "Reading inside Maker Control Panel Mobile"), h("main", null, ring, words, sub, card,
      h("div", { style: "height:8px" }), start,
      h("label", { class: "check", style: "margin-top:10px" }, keep, "Keep listening (tap spool after spool)"),
      h("button", { class: "btn dashed wide", style: "margin-top:10px", onclick: () => { stopNfc(); go("#/nfc-write"); } }, "Write a tag for a roll…")), tabs("home"));
    if (supported && localStorage.getItem("mv.nfcOk") === "1") start.click();
  }
  async function nfcWritePick() {
    const data = await loadFilament(true);
    let words = [];
    const list = h("div", { class: "rows" });
    function draw() {
      const shown = data.filaments.filter(f => matches(f, words)).slice(0, 80);
      list.replaceChildren(...shown.map(f => h("button", { class: "frow", onclick: () => go("#/filament/" + f.id + "/nfc") }, swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: f.name }), h("span", { class: "s", text: rollsText(f) })))));
    }
    draw();
    screen(header("Write a tag", "Pick the roll's filament", { back: "#/nfc" }), h("main", null,
      searchBox("Search: brand, material, colour…", "", v => { words = v.toLowerCase().split(/\s+/).filter(Boolean); draw(); }), list), tabs("home"));
  }
  async function writeTag(link, button) {
    if (!("NDEFReader" in window)) { toast("Writing tags from a web page needs Android + Chrome. Use the NFC Tools app instead.", true); return; }
    try {
      button.disabled = true; button.textContent = "Hold the tag to the back of the phone…";
      await new window.NDEFReader().write({ records: [{ recordType: "url", data: link }] });
      localStorage.setItem("mv.nfcOk", "1");
      toast("Tag written");
      button.textContent = "Written ✓";
    } catch (e) { button.disabled = false; button.textContent = "Write with this phone"; toast(e.name === "NotAllowedError" ? "Allow NFC first." : "Couldn't write the tag: " + (e.message || e), true); }
  }

  // ------------------------------------------------------------------ log a print (filament comes off the rolls)
  async function logScreen(fromId, typed) {
    const [fil, mach, tp, sl] = await Promise.all([api("/api/filament"), api("/api/machines"), api("/api/toprint"), fromId ? Promise.resolve({ files: [] }) : api("/api/sliced").catch(() => ({ files: [] }))]);
    const from = fromId ? tp.items.find(i => i.id === fromId) : null;
    const name = h("input", { class: "text", value: from ? from.title : "", maxlength: "200", "aria-label": "What did you print?", placeholder: "What did you print?" });
    const copies = h("input", { class: "text", value: String(from ? from.copies : 1), inputmode: "numeric", "aria-label": "Copies" });
    // Stage 15 (board 8): tap the printer, tick the slots it used (what's loaded now), type the grams; print time counts
    // toward the printer's maintenance reminders.
    const machine = { value: "" };
    const chips = h("div", { class: "pchips" });
    const slotBox = h("div");
    const drawChips = () => {
      chips.replaceChildren(...mach.machines.map(m => h("button", { class: "pchip" + (machine.value === m.id ? " on" : ""), "aria-pressed": machine.value === m.id ? "true" : "false",
        onclick: () => { machine.value = machine.value === m.id ? "" : m.id; drawChips(); drawSlots(); dropBlank(); } }, m.name.replace(/^(Bambu Lab|Snapmaker) /, ""))));
    };
    const drawSlots = () => {
      const m = mach.machines.find(x => x.id === machine.value);
      const loaded = m ? m.slots.filter(x => x.filament) : [];
      if (!m) { slotBox.replaceChildren(); return; }
      if (!loaded.length) { slotBox.replaceChildren(h("div", { class: "note", style: "margin:8px 0", text: "Nothing is loaded in the " + m.name + " yet. Pick what's in each slot on Machines, or add the filament below." })); return; }
      const usedLines = new Set(); // each To print line fills one slot only, even when two slots hold the same filament
      slotBox.replaceChildren(h("div", { class: "box", style: "margin:8px 0 10px;padding:10px 12px" }, h("div", { class: "small", style: "color:var(--soft);margin-bottom:4px", text: "Which slots did it use? (loaded in the " + m.name.replace(/^(Bambu Lab|Snapmaker) /, "") + " now)" }),
        ...loaded.map(x => {
          const on = h("input", { type: "checkbox", "aria-label": "Used " + x.label });
          const g = h("input", { class: "text", inputmode: "decimal", style: "width:72px;min-height:38px;text-align:right", "aria-label": x.label + " grams", placeholder: "g" });
          const pre = from && from.lines.find((l, i) => l.filament === x.filament.id && !usedLines.has(i));
          if (pre && firstDraw) { usedLines.add(from.lines.indexOf(pre)); on.checked = true; g.value = String(Math.round(pre.grams)); }
          g.addEventListener("input", () => { if (g.value.trim()) on.checked = true; });
          const row = h("div", { class: "slotrow slotuse" }, on, h("span", { class: "slabel", text: x.label }), swatch(x.filament.hex), h("span", { class: "mid", text: x.filament.name + " " + x.filament.material }), g, h("span", { class: "muted small", text: "g" }));
          row.dataset.filament = x.filament.id;
          return row;
        })));
    };
    let firstDraw = true;
    if (from) { const m = mach.machines.find(x => x.name === from.machine); if (m) machine.value = m.id; }
    const hours = h("input", { class: "text", value: "", inputmode: "decimal", style: "width:90px;text-align:center", "aria-label": "Print time for one copy, in hours", placeholder: "h" });
    const outcome = h("select", { class: "text", "aria-label": "How did it go?" }, h("option", { value: "done", text: "Finished" }), h("option", { value: "failed", text: "Failed" }), h("option", { value: "cancelled", text: "Cancelled" }));
    const percent = h("input", { class: "text", value: "50", inputmode: "numeric", "aria-label": "How far it got (%)" });
    const percentRow = h("div", { class: "field hidden" }, h("span", { text: "How far it got (%)" }), arrows(percent, 0, 100, 5));
    outcome.addEventListener("change", () => percentRow.classList.toggle("hidden", outcome.value === "done"));
    const lines = h("div");
    const addLine = (filamentId, grams) => {
      const sel = h("select", { class: "text", "aria-label": "Filament" }, h("option", { value: "", text: "Pick a filament…" }), ...favFirst(fil.filaments).map(f => h("option", { value: f.id, text: star(f) + f.name + " " + f.material })));
      if (filamentId) sel.value = filamentId;
      const g = h("input", { class: "text", value: grams ? String(Math.round(grams)) : "", inputmode: "decimal", style: "width:90px;text-align:right", "aria-label": "Grams", placeholder: "grams" });
      const row = h("div", { class: "logline" }, sel, g, h("span", { class: "muted", text: "g" }), h("button", { class: "sq", "aria-label": "Remove this filament", onclick: () => row.remove() }, "×"));
      lines.append(row);
    };
    // A printer with loaded slots: the empty "Pick a filament…" line isn't needed (it comes back with "+ A filament that isn't loaded").
    const dropBlank = () => { if (!loadedIds().length) return; for (const r of [...lines.children]) if (!r.querySelector("select").value && !r.querySelector("input").value.trim()) r.remove(); };
    drawChips(); drawSlots(); firstDraw = false;
    // Lines from the To print list that aren't loaded in the chosen printer still show as their own lines.
    const loadedIds = () => { const m = mach.machines.find(x => x.id === machine.value); return m ? m.slots.filter(x => x.filament).map(x => x.filament.id) : []; };
    if (from && from.lines.length) { const ids = loadedIds(); const rest = from.lines.filter(l => !ids.includes(l.filament)); rest.forEach(l => addLine(l.filament, l.grams)); if (!rest.length && !ids.length) addLine(); }
    else if (!loadedIds().length) addLine();
    const save = h("button", { class: "btn primary wide", style: "margin-top:14px" }, "Log print");
    save.addEventListener("click", async () => {
      const fromSlots = [...slotBox.querySelectorAll(".slotuse")].filter(r => r.querySelector("input[type=checkbox]").checked)
        .map(r => ({ filament: r.dataset.filament, grams: parseFloat(r.querySelector("input.text").value.replace(",", ".")) || 0 }));
      if (fromSlots.some(l => !l.grams)) { toast("Type the grams for each ticked slot (from the slicer).", true); return; }
      const time = hours.value.trim() ? parseFloat(hours.value.replace(",", ".")) : 0;
      if (hours.value.trim() && !(time >= 0 && time <= 720)) { toast("Print time: hours for one copy, e.g. 2.5", true); return; }
      const body = { title: name.value, copies: parseInt(copies.value, 10) || 1, machine: machine.value || null, outcome: outcome.value, percent: parseInt(percent.value, 10) || 0, fromToPrint: from ? from.id : null,
        minutes: Math.round((time || 0) * 60),
        lines: fromSlots.concat([...lines.children].map(r => ({ filament: r.querySelector("select").value || null, grams: parseFloat(r.querySelector("input").value.replace(",", ".")) || 0 }))) };
      if (!body.title.trim()) { toast("Give the print a name.", true); return; }
      save.disabled = true;
      try {
        const r = await api("/api/log", body);
        toast(r.notes.length ? r.notes[0] : "Print logged");
        await emptiesAfterLog(r.empties);
        go("#/home");
      } catch (e) { save.disabled = false; toast(e.message, true); }
    });
    screen(header("Log a print", from ? "From your To print list" : "Filament comes off the rolls", { back: "#/home" }), h("main", null,
      !from && sl.files.length ? logTabs("type") : null,
      h("label", { class: "field" }, h("span", { text: "What did you print?" }), name),
      mach.machines.length ? h("div", { class: "field" }, h("span", { text: "Printer" }), chips) : null, slotBox,
      h("div", { style: "display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end" }, h("div", { class: "field" }, h("span", { text: "Copies" }), arrows(copies, 1, 1000)),
        h("label", { class: "field" }, h("span", { text: "Hours (1 copy)" }), hours)),
      h("label", { class: "field" }, h("span", { text: "How did it go?" }), outcome), percentRow,
      h("div", { class: "muted small", style: "margin:6px 0", text: "Grams are for all copies, from the slicer. Hours count toward the printer's maintenance reminders." }), lines,
      h("button", { class: "btn dashed wide", style: "margin-top:6px", onclick: () => addLine() }, "+ A filament that isn't loaded"),
      save,
      h("div", { class: "note small", style: "margin-top:14px", text: "It takes the grams off the open roll with the least left, like on the laptop." + (sl.files.length ? "" : " Export sliced files (Ctrl+G in Bambu Studio) into your library and they'll show here under From a file, with the grams filled in.") })), tabs("home"));
  }

  // ------------------------------------------------------------------ Stage 16: log a print from a sliced 3MF (boards 9–10)
  const timeText = sec => { const m = Math.round(sec / 60); return m < 60 ? m + " m" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " m"; };
  const shortMachine = n => (n || "").replace(/^(Bambu Lab|Snapmaker) /, "");
  function logTabs(on) {
    return h("div", { class: "seg", role: "group", "aria-label": "How to log it" },
      h("button", { class: on === "file" ? "on" : "", "aria-pressed": on === "file" ? "true" : "false", onclick: () => go("#/log") }, "From a file"),
      h("button", { class: on === "type" ? "on" : "", "aria-pressed": on === "type" ? "true" : "false", onclick: () => go("#/log/type") }, "Type it in"));
  }
  async function logPickScreen() {
    const { files } = await api("/api/sliced");
    if (!files.length) { await logScreen(null, true); return; }
    let words = "";
    const list = h("div");
    const draw = () => {
      const w = words.trim().toLowerCase();
      const shown = files.filter(f => !w || (f.name + " " + f.project + " " + f.printer).toLowerCase().includes(w)).slice(0, 40);
      list.replaceChildren(...(shown.length ? shown.map(f => h("div", { class: "box", style: "padding:10px 12px;margin-bottom:10px" },
        h("div", { style: "display:flex;align-items:baseline;gap:8px" }, h("span", { style: "flex:1;font-weight:600;overflow-wrap:anywhere", text: f.title }), h("span", { class: "muted small", text: f.machineName ? shortMachine(f.machineName) : f.printer })),
        f.project ? h("div", { class: "muted small", text: f.project }) : null,
        ...f.plates.map(p => h("button", { class: "lrow", style: "min-height:46px", "aria-label": f.title + ", " + p.name + ", " + timeText(p.seconds) + ", " + Math.round(p.grams) + " grams", onclick: () => go("#/log-file/" + f.key + "/" + p.n) },
          h("span", { style: "width:64px;font-size:13px;color:var(--soft)", text: p.name }),
          h("span", { style: "display:flex;gap:3px;flex-wrap:wrap;max-width:90px" }, ...p.filament.map(x => swatch(x.hex))),
          h("span", { style: "flex:1;text-align:right;font-size:13px;color:var(--soft)", text: timeText(p.seconds) + " · " + Math.round(p.grams) + " g" + (p.logged ? " · logged " + p.logged + "×" : "") }),
          h("span", { class: "muted", text: "›" }))))) : [h("div", { class: "muted", style: "padding:8px 2px", text: "No sliced file matches “" + words + "”." })]));
    };
    draw();
    screen(header("Log a print", "Pick the sliced file you printed", { back: "#/home" }), h("main", null, logTabs("file"),
      searchBox("Search: chain, phone stand…", "", v => { words = v; draw(); }),
      h("div", { class: "muted small", style: "margin:0 2px 8px", text: "Recent sliced files" }), list,
      h("div", { class: "muted small", style: "margin-top:6px", text: "Only sliced 3MF files have grams: in Bambu Studio or Orca use Export plate sliced file (Ctrl+G) into a folder Maker Control Panel watches. The laptop reads them and sends the numbers here; the files stay on Google Drive." })), tabs("home"));
  }

  async function fileLogScreen(key, plateNo) {
    const [{ file }, fil, mach] = await Promise.all([api("/api/sliced/" + key), api("/api/filament"), api("/api/machines")]);
    const plate = file.plates.find(p => p.n === plateNo);
    if (!plate) throw new Error("That plate isn't in the file any more.");
    const name = h("input", { class: "text", value: file.title + (file.plates.length > 1 || plate.name !== "Plate 1" ? " · " + plate.name : ""), maxlength: "200", "aria-label": "What did you print?" });
    const machine = { value: file.machine || "" };
    const chips = h("div", { class: "pchips" });
    const rows = h("div");
    const filamentSelect = (chosen, material, placeholder) => {
      const fits = f => window.MVStore.matchSliced([{ material, hex: "#808080" }], [], [f])[0].filament ? 0 : 1;
      const all = fil.filaments.slice().sort((a, b) => (b.favourite ? 1 : 0) - (a.favourite ? 1 : 0) || fits(a) - fits(b) || a.name.localeCompare(b.name));
      const sel = h("select", { class: "text", style: "flex:1;min-width:0;min-height:38px", "aria-label": "Filament" }, h("option", { value: "", text: placeholder || "Pick a filament…" }), ...all.map(f => h("option", { value: f.id, text: star(f) + f.name + " " + f.material })));
      sel.value = chosen || "";
      return sel;
    };
    const drawRows = () => {
      const m = mach.machines.find(x => x.id === machine.value);
      const slots = m ? m.slots.filter(x => x.filament) : [];
      // Stage 17 note 11: with a printer picked, only what's loaded is matched (by actual colour); the rest says so.
      const match = window.MVStore.matchSliced(plate.filament, slots, fil.filaments, !!m);
      rows.replaceChildren(...plate.filament.map((l, i) => {
        const on = h("input", { type: "checkbox", checked: true, "aria-label": "Used: " + l.material + " " + Math.round(l.grams) + " g" });
        const sel = filamentSelect(match[i].filament, l.material, match[i].notLoaded ? "Not loaded on " + shortMachine(m.name) + " — pick one" : null);
        if (match[i].notLoaded) sel.classList.add("needpick");
        const g = h("input", { class: "text", value: String(Math.round(l.grams * 10) / 10), inputmode: "decimal", style: "width:64px;min-height:38px;text-align:right", "aria-label": "Grams for one copy" });
        const row = h("div", { class: "slotrow slotuse", style: "flex-wrap:wrap;padding:4px 0" }, on, h("span", { class: "slabel", text: match[i].slot || "—" }), swatch(l.hex), sel, g, h("span", { class: "muted small", text: "g" }));
        row.dataset.slicer = String(l.id); row.dataset.material = l.material; row.dataset.hex = l.hex;
        return row;
      }));
      if (!plate.filament.length) rows.replaceChildren(h("div", { class: "muted small", text: "The file didn't list its filament. Add it with Type it in." }));
    };
    const drawChips = () => chips.replaceChildren(...mach.machines.map(m => h("button", { class: "pchip" + (machine.value === m.id ? " on" : ""), "aria-pressed": machine.value === m.id ? "true" : "false",
      onclick: () => { machine.value = machine.value === m.id ? "" : m.id; drawChips(); drawRows(); } }, shortMachine(m.name))));
    drawChips(); drawRows();
    const copies = h("input", { class: "text", value: "1", inputmode: "numeric", "aria-label": "Copies" });
    const outcome = h("select", { class: "text", "aria-label": "How did it go?" }, h("option", { value: "done", text: "Finished" }), h("option", { value: "failed", text: "Failed" }), h("option", { value: "cancelled", text: "Cancelled" }));
    const hours = h("input", { class: "text", value: String(Math.round(plate.seconds / 360) / 10), inputmode: "decimal", style: "width:80px;text-align:center", "aria-label": "Print time for one copy, in hours" });
    const percent = h("input", { class: "text", value: "50", inputmode: "numeric", "aria-label": "How far it got (%)" });
    const percentRow = h("div", { class: "field hidden" }, h("span", { text: "How far it got (%)" }), arrows(percent, 0, 100, 5));
    outcome.addEventListener("change", () => percentRow.classList.toggle("hidden", outcome.value === "done"));
    const save = h("button", { class: "btn primary wide", style: "margin-top:14px" }, "Log print");
    save.addEventListener("click", async () => {
      const n = parseInt(copies.value, 10);
      if (!(n >= 1 && n <= 1000)) { toast("Copies: 1 to 1000.", true); return; }
      const pct = outcome.value === "done" ? 100 : parseInt(percent.value, 10);
      if (!(pct >= 0 && pct <= 100)) { toast("How far it got: 0 to 100 %.", true); return; }
      const time = hours.value.trim() ? parseFloat(hours.value.replace(",", ".")) : 0;
      if (!(time >= 0 && time <= 720)) { toast("Print time: hours for one copy, e.g. 2.5", true); return; }
      const share = n * pct / 100;
      const used = [...rows.querySelectorAll(".slotuse")].filter(r => r.querySelector("input[type=checkbox]").checked);
      const lines = [];
      const unpicked = used.filter(r => !r.querySelector("select").value).length;
      if (unpicked && !confirm(plural(unpicked, "colour") + " still say “pick one”. Log without taking " + (unpicked === 1 ? "it" : "them") + " off a roll?")) return;
      for (const r of used) {
        const g = parseFloat(r.querySelector("input.text").value.replace(",", "."));
        if (!(g >= 0 && g <= 100000)) { toast("Check the grams.", true); return; }
        lines.push({ filament: r.querySelector("select").value || null, grams: Math.round(g * share * 100) / 100, slicerId: parseInt(r.dataset.slicer, 10) || 0, material: r.dataset.material, hex: r.dataset.hex });
      }
      if (!name.value.trim()) { toast("Give the print a name.", true); return; }
      save.disabled = true;
      try {
        const r = await api("/api/log", { title: name.value, copies: n, machine: machine.value || null, outcome: outcome.value, percent: pct, minutes: Math.round(time * 60), project: file.projectId, file: { key: file.key, plates: [plate.n] }, lines });
        toast(r.notes.length ? r.notes[0] : "Print logged");
        await emptiesAfterLog(r.empties);
        go("#/home");
      } catch (e) { save.disabled = false; toast(e.message, true); }
    });
    const picked = mach.machines.find(x => x.id === file.machine);
    screen(header("Log a print", file.title + " · " + plate.name, { back: "#/log" }), h("main", null,
      h("div", { class: "note", style: "margin:0 0 12px", text: "Filled in from the file: " + timeText(plate.seconds) + ", " + Math.round(plate.grams) + " g." + (picked ? " The " + shortMachine(picked.name) + " was picked because the file was sliced for it." : file.printer ? " Sliced for: " + file.printer + "." : "") }),
      plate.logged ? h("div", { class: "note warn", style: "margin:0 0 12px", text: "This plate is in the print log already (" + plate.logged + "×). Logging it again adds another print." }) : null,
      h("label", { class: "field" }, h("span", { text: "What did you print?" }), name),
      mach.machines.length ? h("div", { class: "field" }, h("span", { text: "Printer" }), chips) : null,
      h("div", { class: "box", style: "padding:10px 12px" }, h("div", { class: "small", style: "color:var(--soft);margin-bottom:4px", text: "Filament (matched to what's loaded)" }), rows),
      h("div", { style: "display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end" }, h("div", { class: "field" }, h("span", { text: "Copies" }), arrows(copies, 1, 1000)),
        h("label", { class: "field" }, h("span", { text: "Hours" }), hours)),
      h("label", { class: "field" }, h("span", { text: "How did it go?" }), outcome), percentRow,
      h("div", { class: "muted small", style: "margin:6px 0", text: "Grams and time are for 1 copy; copies multiply them. Failed partway? Pick Failed and the % — only that much comes off the rolls." }),
      save), tabs("home"));
  }

  // ------------------------------------------------------------------ shopping list
  async function shoppingScreen() {
    const [fil, sup] = await Promise.all([api("/api/filament"), api("/api/supplies")]);
    const items = sup.items.filter(x => x.out || x.low);
    const lowFil = fil.filaments.filter(f => f.low && f.unopened === 0);
    screen(header("Shopping list", plural(items.length + lowFil.length, "thing"), { back: "#/home" }), h("main", null,
      items.length ? h("div", { class: "box" }, h("h2", { text: "Supplies" }), ...items.map(x => h("div", { class: "lrow" }, h("span", { class: "mid" }, h("span", { class: "n", text: x.name }),
        h("span", { class: "s", text: [x.size, (sup.drawers.find(d => d.id === x.drawer) || {}).name || "Unsorted", x.quantity + " left" + (x.warnBelow ? " (warn below " + x.warnBelow + ")" : "")].filter(Boolean).join(" · ") })),
        x.buyUrl && /^https?:\/\//i.test(x.buyUrl) ? h("a", { class: "pill", href: x.buyUrl, target: "_blank", rel: "noopener noreferrer", text: "Shop" }) : h("span", { class: "pill low", text: x.out ? "Out" : "Low" })))) : null,
      lowFil.length ? h("div", { class: "box" }, h("h2", { text: "Filament (last roll running low)" }), ...lowFil.map(f => h("button", { class: "lrow", onclick: () => go("#/filament/" + f.id) }, swatch(f.hex), h("span", { class: "mid" }, h("span", { class: "n", text: f.name + " " + f.material }), h("span", { class: "s", text: amountText(f) }))))) : null,
      !items.length && !lowFil.length ? h("div", { class: "muted", text: "Nothing to buy right now." }) : null), tabs("supplies"));
  }

  // ------------------------------------------------------------------ more
  async function moreScreen() {
    const conflicts = Object.values(store.conflicts || {}).filter(c => !c.resolved).length;
    const last = store.state.lastSyncUtc ? new Date(store.state.lastSyncUtc).toLocaleString() : "not yet";
    const recent = (store.recent || []).slice(0, 8);
    const signedIn = Drive.signedIn();
    screen(header("More", store.state.deviceName || ""),
      h("main", null,
        h("div", { class: "box" }, h("h2", { text: "Sync" }),
          signedIn ? null : h("div", { class: "note warn", style: "margin:0 0 10px", text: "Signed out of Google. Your library stays on this phone and syncs again when you sign in." }),
          h("div", { text: "Last synced " + last + (signedIn && Drive.email ? " · " + Drive.email : "") }),
          h("div", { class: "muted small", style: "margin-top:4px", text: "“" + folderName() + "” in your Google Drive. Changes made here wait on the phone when it's offline and go out when it's back." }),
          sync.message ? h("div", { class: "note warn", style: "margin:10px 0 0", text: sync.message }) : null,
          conflicts ? h("div", { class: "note warn", style: "margin:10px 0 0", text: plural(conflicts, "thing") + " to check: open Maker Control Panel on the laptop › Sync › Check changes." }) : null,
          h("button", { class: "btn primary wide", style: "margin-top:12px", onclick: async () => { await runSync(true); render(); } }, signedIn ? "Sync now" : "Sign in with Google")),
        recent.length ? h("div", { class: "box" }, h("h2", { text: "Recent changes from other devices" }), ...recent.map(r => h("div", { class: "s", style: "padding:4px 0" }, h("span", { style: "color:var(--blue-text)", text: r.device + "  " }), r.text))) : null,
        h("div", { class: "rows" },
          h("button", { class: "frow", onclick: () => go("#/projects") }, icon("projects"), h("span", { class: "mid" }, h("span", { class: "n", text: "Projects" }), h("span", { class: "s", text: "Read only · open files on the computers" }))),
          h("button", { class: "frow", onclick: () => go("#/toprint") }, icon("projects"), h("span", { class: "mid" }, h("span", { class: "n", text: "To print list" }))),
          h("button", { class: "frow", onclick: () => go("#/scan-photo") }, icon("scan"), h("span", { class: "mid" }, h("span", { class: "n", text: "Scan from a photo" }), h("span", { class: "s", text: "If the live camera doesn't work" }))),
          h("button", { class: "frow", onclick: () => go("#/tagsets") }, icon("tag"), h("span", { class: "mid" }, h("span", { class: "n", text: "Tag sets" }), h("span", { class: "s", text: "Reused Bambu RFID tags, numbered" }))),
          h("button", { class: "frow", onclick: () => go("#/nfc-blank") }, icon("tag"), h("span", { class: "mid" }, h("span", { class: "n", text: "Set up blank NFC tags" })))),
        h("div", { class: "box", style: "margin-top:14px" }, h("h2", { text: "Install" }),
          h("div", { class: "muted", text: "Android (Chrome): ⋮ › Add to Home screen or Install app. iPhone (Safari): Share › Add to Home Screen. It opens full screen with its own icon." })),
        signedIn ? h("button", { class: "btn ghost wide", onclick: async () => {
          if (!confirm("Sign out of Google on this phone? Its copy of the library stays until you set it up again.")) return;
          await Drive.signOut(); setSync("signin"); toast("Signed out of Google"); render();
        } }, "Sign out of Google") : null,
        h("div", { style: "height:10px" }),
        h("button", { class: "btn ghost danger wide", onclick: async () => {
          if (!confirm("Set up Maker Control Panel Mobile again? Changes not yet sent are lost; everything already synced stays in your Google Drive.")) return;
          store = E.emptyStore(); await saveNow(); location.hash = "#/setup"; render();
        } }, "Set up again"),
        h("div", { class: "muted small", style: "margin-top:18px", text: "Maker Control Panel Mobile (Stage 18). Bambu Lab colour names and codes as Bambu publishes them. Barcode reading uses ZXing (Apache 2.0). The home Wi-Fi phone page from the laptop (Phone in the sidebar) still works too." }),
        h("div", { class: "small", style: "margin-top:10px" }, h("a", { href: "privacy.html", style: "color:var(--blue-text)", text: "Privacy policy" }), h("span", { class: "muted", text: "  ·  " }), h("a", { href: "home.html", style: "color:var(--blue-text)", text: "About Maker Control Panel" }))), tabs("more"));
  }

  // ------------------------------------------------------------------ routing
  async function refresh() { state.projects = null; state.filament = null; state.choices = null; await runSync(true); render(); }
  let renderId = 0;
  async function render() {
    const id = ++renderId;
    // Stage 17: a sheet (colour picker, move, tags…) never outlives the screen it was opened on.
    document.querySelectorAll(".sheet-back").forEach(x => { if (x.close) x.close(); else x.remove(); });
    const raw = location.hash.replace(/^#\/?/, "");
    const parts = raw.split("/").map(decodeURIComponent);
    const [a, b, c] = parts;
    if (a !== "scan") stopCamera();
    if (a !== "nfc") stopNfc();
    stopMachineListen();
    if (state.stopSlotWrite) { state.stopSlotWrite(); state.stopSlotWrite = null; }
    document.querySelectorAll(".donecard").forEach(x => { if (a !== "machine") x.remove(); });
    if (!["scan", "scan-photo", "nfc", "machine"].includes(a)) state.slotPick = null;
    try {
      if (!store.state.deviceId || a === "setup") { await setupScreen(); return; }
      if (a === "project" && b) await projectScreen(b);
      else if (a === "projects") await projectsScreen();
      else if (a === "filament" && b && c === "label") await labelScreen(b);
      else if (a === "filament" && b && c === "barcodes") await barcodesScreen(b);
      else if (a === "filament" && b && c === "nfc") await nfcScreen(b);
      else if (a === "tag" && b) await tagScreen(b);
      else if (a === "supplies") await suppliesScreen(null);
      else if (a === "toprint") await toPrintScreen();
      else if (a === "check" && /^\d+$/.test(b || "")) await CHECK().printScreen(parseInt(b, 10));
      else if (a === "check") CHECK().listScreen();
      else if (a === "machines") await machinesScreen();
      else if (a === "machine" && b && c === "slot") await machineScreen(b, parseInt(parts[3], 10));
      else if (a === "machine" && b) await machineScreen(b);
      else if (a === "slottags" && b) await slotTagsScreen(b);
      else if (a === "shopping") await shoppingScreen();
      else if (a === "drawer" && b) await suppliesScreen(b);
      else if (a === "nfc-blank") blankTagScreen();
      else if (a === "tagsets") await tagSetsScreen();
      else if (a === "nfc-write") await nfcWritePick();
      else if (a === "nfc") await nfcReadScreen();
      else if (a === "log" && b === "type") await logScreen(null, true);
      else if (a === "log" && b) await logScreen(b);
      else if (a === "log") await logPickScreen();
      else if (a === "log-file" && b && c) await fileLogScreen(b, parseInt(c, 10));
      else if (a === "filament" && b) await filamentDetail(b);
      else if (a === "filament") await filamentScreen();
      else if (a === "add") await addScreen(b || "");
      else if (a === "scan") await liveScanScreen();
      else if (a === "scan-photo") await scanScreen();
      else if (a === "learn" && b && c === "supply") await SUP().pickScreen(b);
      else if (a === "learn" && b && (c === "move" || c === "filament" || /^NFC:/i.test(b))) await learnScreen(b, c === "move");
      else if (a === "learn" && b) SUP().chooseScreen(b);
      else if (a === "supply" && b && c === "edit") await SUP().formScreen(null, b);
      else if (a === "supply" && b) await SUP().detailScreen(b);
      else if (a === "add-supply") await SUP().formScreen(b || "", null);
      else if (a === "more") await moreScreen();
      else await homeScreen();
    } catch (e) {
      if (id === renderId) errorScreen("Maker Control Panel", e, "#/home");
    }
    void id;
  }
  async function start() {
    const saved = await loadStore();
    if (saved && saved.version === 1) store = saved;
    localApi = window.MVStore.createApi(() => store, changedLocally, () => ({ paired: true, library: "Maker Control Panel", phone: store.state.deviceName, version: "Mobile" }));
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
    window.addEventListener("hashchange", render);
    window.addEventListener("online", () => runSync(false));
    window.addEventListener("offline", () => setSync("offline"));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") runSync(false); else { stopCamera(); stopNfc(); } });
    setInterval(() => { if (document.visibilityState === "visible") runSync(false); }, 60000);
    setInterval(() => { if (document.visibilityState === "visible" && onCheck()) checkSync(); }, 15000);
    // Opening the app after a while: Google gives a fresh key without asking (a quick trip there and back).
    if (store.state.deviceId && navigator.onLine && Drive.renewOnOpen()) return;
    if (Drive.answer && Drive.answer.error) setSync("signin", "Google wants you to sign in again: tap “Tap to sync”.");
    else if (store.state.deviceId) { setSync(navigator.onLine ? "idle" : "offline"); runSync(false); }
    render();
  }
  start();
})();
