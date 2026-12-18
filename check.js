// Maker Control Panel Mobile — To check (Stage 29). The laptop app writes the prints waiting to be checked into the sync
// folder (check/list-<computer>.json); this phone shows them and writes back what was chosen (check/answers-<phone>.json).
// The laptop logs them. The phone never logs a print itself, so a print can't be logged twice from here.
// MVCheck: the rules (no screen, also run by the tests). MVCheckScreens: the screens.
"use strict";
(function (root) {
  const FOLDER = "check", MIME = "application/json";
  const CLOSED_AFTER = 8 * 60000, KEEP_DONE = 24 * 3600000, TOO_OLD = 30 * 24 * 3600000;

  function box(store) {
    const c = store.check || (store.check = {});
    for (const [k, v] of [["pending", []], ["lists", []], ["outcomes", []], ["written", {}]]) if (!c[k]) c[k] = v;
    return c;
  }
  const time = v => { const t = Date.parse(v || ""); return isNaN(t) ? 0 : t; };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

  // ---------------------------------------------------------------- with Google Drive
  const seen = {}; // file id → { key, list }
  function parseList(text) {
    try {
      const j = JSON.parse(text);
      return j && j.format === "makervault-check" && j.version === 1 && Array.isArray(j.prints) && Array.isArray(j.results) ? j : null;
    } catch (e) { return null; }
  }
  async function readLists(cloud, folders) {
    const lists = [], files = {};
    for (const folder of folders) {
      files[folder] = await cloud.list(folder);
      for (const f of files[folder]) {
        if (!/^list-[0-9a-z-]+\.json$/i.test(f.name) || f.size > 1048576) continue;
        const key = f.modified + "|" + f.size;
        if (!seen[f.id] || seen[f.id].key !== key) seen[f.id] = { key, list: parseList(await cloud.read(f.id)) };
        if (seen[f.id].list) lists.push(seen[f.id].list);
      }
    }
    return { lists, files };
  }
  function answersFile(store) {
    return JSON.stringify({ format: "makervault-answers", version: 1, device: store.state.deviceId, answers: box(store).pending.map(p => p.answer) });
  }
  /// Gets the newest lists, sees what became of this phone's answers, and sends the answers not done yet. Safe to call any time.
  async function sync(store, cloud, folderId, save, now) {
    const c = box(store);
    const folders = await cloud.folders(folderId, FOLDER);
    if (!folders.length) return false; // the laptop hasn't made it yet (older version, or sync just started)
    const { lists, files } = await readLists(cloud, folders);
    c.lists = lists;
    settle(store, now || Date.now());
    const name = "answers-" + store.state.deviceId + ".json";
    for (const folder of folders) {
      const text = answersFile(store), mine = files[folder].find(f => f.name === name);
      if (mine ? c.written[folder] === text : !c.pending.length) continue;
      if (mine) await cloud.update(mine.id, text, MIME); else await cloud.create(folder, name, text, MIME);
      c.written[folder] = text;
    }
    await save();
    return true;
  }

  // ---------------------------------------------------------------- the rules
  const FINAL = ["logged", "already", "dismissed", "gone"];
  /// Answers the laptop has done leave "waiting for the laptop". When two computers looked, the one that logged it counts.
  function settle(store, now) {
    const c = box(store), by = {};
    for (const l of c.lists) for (const r of l.results) if (!by[r.answer] || r.result === "logged") by[r.answer] = r;
    for (const p of c.pending.slice()) {
      const r = by[p.answer.id];
      if (!r && now - time(p.answer.atUtc) <= TOO_OLD) continue;
      c.pending.splice(c.pending.indexOf(p), 1);
      if (!r) continue;
      c.outcomes = c.outcomes.filter(o => o.job !== p.answer.job);
      c.outcomes.unshift({ id: p.answer.id, job: p.answer.job, bridge: p.answer.bridge, action: p.answer.action, result: r.result, text: r.text, title: r.title || p.print.name, print: p.print, at: now });
    }
    for (const o of c.outcomes) if (o.result === "already" && by[o.id] && by[o.id].result === "logged") { o.result = "logged"; o.text = by[o.id].text; }
    c.outcomes = c.outcomes.filter(o => now - o.at < KEEP_DONE).slice(0, 30);
  }
  const fresh = (l, now) => now - time(l.updatedUtc) < CLOSED_AFTER;
  /// The list to show: from a computer that's open and hears the Pi, else the newest one.
  function bestList(lists, now) {
    const good = l => fresh(l, now) && l.piOnline ? 1 : 0;
    return lists.slice().sort((a, b) => good(b) - good(a) || time(b.updatedUtc) - time(a.updatedUtc))[0] || null;
  }
  function view(store, now) {
    now = now || Date.now();
    const c = box(store), list = bestList(c.lists, now);
    const answered = {};
    for (const p of c.pending) if (p.answer.action !== "undo") answered[p.answer.job] = p;
    // a print already settled doesn't come back because the shown list is older than its answer
    const ended = new Set(c.outcomes.filter(o => FINAL.includes(o.result) && list && time(list.updatedUtc) <= o.at + 60000).map(o => o.job));
    const open = list ? list.prints.filter(p => !answered[p.id] && !ended.has(p.id)) : [];
    const isLater = p => time(p.laterUtc) > now;
    return {
      list, waiting: open.filter(p => !isLater(p)), later: open.filter(isLater), pending: Object.values(answered), outcomes: c.outcomes, count: open.length,
      state: !list ? "none" : !fresh(list, now) ? "closed" : list.needsUpdate ? "update" : !list.piOnline ? "pi" : "ok",
    };
  }
  const needsPick = l => l.grams > 0 && (l.guess || !l.filament);
  function tag(p) {
    if (!(p.grams > 0) || !p.lines.length) return { text: "grams unknown", low: true };
    const n = p.lines.filter(needsPick).length;
    return n ? { text: n + " to pick", low: true } : { text: p.approved ? "waiting for the laptop" : "ready", low: false };
  }
  /// What's picked per colour to begin with: the sure rolls. A guess starts open: it must be confirmed or changed.
  const firstPicks = p => p.lines.map(l => needsPick(l) || !(l.grams > 0) ? null : { filament: l.filament, none: false });
  const canLog = (p, picks) => p.lines.every((l, i) => !(l.grams > 0) || !!picks[i]);

  function add(store, print, bridge, action, more, now) {
    const c = box(store), old = c.pending.find(p => p.answer.job === print.id);
    const at = Math.max(now || Date.now(), old ? time(old.answer.atUtc) + 1 : 0);
    const answer = Object.assign({ id: newId(), bridge, job: print.id, action, undoes: "", sig: print.sig || "", lines: [], atUtc: new Date(at).toISOString() }, more || {});
    // "Dismiss, Undo, Log it" quickly: the laptop may have done the Dismiss already, so the new answer takes it back too
    if (action === "log" || action === "later") { if (old && old.answer.undoes === "dismiss") answer.undoes = "dismiss"; }
    c.pending = c.pending.filter(p => p !== old);
    c.outcomes = c.outcomes.filter(o => o.job !== print.id); // what happened before is old news now
    c.pending.push({ answer, print });
    return answer;
  }
  const log = (store, print, bridge, picks, now) =>
    add(store, print, bridge, "log", { lines: print.lines.map((l, i) => l.grams > 0 && picks[i] ? { i, filament: picks[i].none ? null : picks[i].filament, none: !!picks[i].none } : null).filter(Boolean) }, now);
  const later = (store, print, bridge, now) => add(store, print, bridge, "later", null, now);
  const dismiss = (store, print, bridge, now) => add(store, print, bridge, "dismiss", null, now);
  /// Takes back an answer that waits for the laptop, or a Dismiss the laptop already did. False: too late.
  function undo(store, job, now) {
    const c = box(store), p = c.pending.find(x => x.answer.job === job && x.answer.action !== "undo");
    if (p) { add(store, p.print, p.answer.bridge, "undo", { undoes: p.answer.undoes === "dismiss" ? "dismiss" : p.answer.action }, now); return true; }
    const o = c.outcomes.find(x => x.job === job && x.result === "dismissed" && x.action === "dismiss");
    if (!o) return false;
    add(store, o.print, o.bridge, "undo", { undoes: "dismiss" }, now);
    c.outcomes = c.outcomes.filter(x => x !== o);
    return true;
  }
  function distance(a, b) {
    const n = (x, i) => parseInt(x.substr(i, 2), 16), ok = x => /^#[0-9a-f]{6}$/i.test(x || "");
    if (!ok(a) || !ok(b)) return 1e9;
    const r = (n(a, 1) + n(b, 1)) / 2, dr = n(a, 1) - n(b, 1), dg = n(a, 3) - n(b, 3), db = n(a, 5) - n(b, 5);
    return Math.sqrt((2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db);
  }
  const base = m => (/^[a-z0-9]+/i.exec(m || "") || [""])[0].toUpperCase();
  /// The rolls to choose from: loaded on that printer first (closest colour first), then others of the same material; a search looks at all.
  function rolls(list, print, line, filaments, search) {
    const w = (search || "").trim().toLowerCase(), byId = Object.fromEntries(filaments.map(f => [f.id, f]));
    const near = (a, b) => distance(line.hex, a.f.hex) - distance(line.hex, b.f.hex);
    const hit = f => !w || w.split(/\s+/).every(x => (f.name + " " + f.material).toLowerCase().includes(x));
    const slots = {};
    for (const s of (list && list.loaded && list.loaded[print.printerId]) || []) if (byId[s.filament]) (slots[s.filament] = slots[s.filament] || []).push(s.slot);
    const loaded = Object.keys(slots).map(id => ({ f: byId[id], slot: slots[id].join(", ") })).sort(near);
    if (loaded.length && distance(line.hex, loaded[0].f.hex) < 1e9) loaded[0].closest = true;
    const other = filaments.filter(f => !slots[f.id] && (f.total > 0) && (w || !line.material || base(f.material) === base(line.material))).map(f => ({ f, slot: "" })).sort(near);
    return { loaded: loaded.filter(x => hit(x.f)), other: other.filter(x => hit(x.f)).slice(0, 60) };
  }

  root.MVCheck = { sync, view, tag, firstPicks, canLog, needsPick, log, later, dismiss, undo, rolls, bestList, settle, CLOSED_AFTER };

  // ---------------------------------------------------------------- the screens
  root.MVCheckScreens = function ({ h, go, screen, header, tabs, toast, swatch, sheet, searchBox, plural, store, saveNow, filaments, syncNow, signedOut }) {
    const C = root.MVCheck;
    const picksFor = {}; // what's picked so far, while the app is open: job → { sig, picks }
    const g = v => (Math.round(v * 10) / 10).toLocaleString() + " g";
    function when(utc) {
      const t = time(utc); if (!t) return "";
      const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
      return (days === 0 ? "Today " : days === 1 ? "Yesterday " : days === -1 ? "Tomorrow " : d.toLocaleDateString([], { month: "short", day: "numeric" }) + " ") + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    function ago(utc) {
      const m = Math.floor((Date.now() - time(utc)) / 60000);
      return m < 1 ? "just now" : m < 60 ? plural(m, "minute") + " ago" : m < 1440 ? plural(Math.floor(m / 60), "hour") + " ago" : plural(Math.floor(m / 1440), "day") + " ago";
    }
    const length = m => !(m > 0) ? "" : [m >= 60 ? Math.floor(m / 60) + " h" : "", m % 60 ? m % 60 + " min" : ""].filter(Boolean).join(" ");
    const outcomeWord = p => /^fail/i.test(p.outcome) ? "failed at " + p.percent + "%" : /^cancel/i.test(p.outcome) ? "cancelled at " + p.percent + "%" : "";
    const pill = t => h("span", { class: "pill " + (t.low ? "low" : "ok"), text: t.text });
    const dots = p => h("div", { class: "ckdots" }, p.lines.filter(l => l.grams > 0).map(l => h("span", null, swatch(l.hex, "dot"), g(l.grams))));
    const facts = p => [p.grams > 0 ? g(p.grams) : "", p.grams > 0 ? plural(p.lines.filter(l => l.grams > 0).length, "colour") : "", length(p.minutes), outcomeWord(p)].filter(Boolean).join(" · ");

    /// Says plainly when the list may be old, or when nothing will happen until something is fixed.
    function notices(v) {
      const warn = text => h("div", { class: "note warn", role: "status", text });
      if (signedOut()) return warn("Tap “Tap to sync” to sign in to Google. Until then this list may be old, and what you choose waits on this phone.");
      switch (v.state) {
        case "none": return h("div", { class: "note", text: "No list from the laptop yet. It comes when Maker Control Panel is open on the laptop (version 0.23.0 or newer, with sync on). This page looks again by itself." });
        case "closed": return warn("The laptop app looks closed. Last heard from " + (v.list.computer || "the laptop") + " " + ago(v.list.updatedUtc) + ", so newer prints may be missing. You can still choose: it's done when the app is open again.");
        case "update": return warn("The bridge needs its update first: on the laptop, Bridge › Update bridge. What you choose here waits until then.");
        case "pi": return warn((v.list.computer || "The laptop") + " can't reach the Pi right now" + (v.list.piSeenUtc ? " (last heard " + ago(v.list.piSeenUtc) + ")" : "") + ", so newer prints may be missing. What you choose here is done when it's back.");
      }
      return null;
    }
    async function changed() { await saveNow(); syncNow(); }
    const undoButton = job => h("button", { class: "btn small", onclick: async () => {
      if (!C.undo(store(), job)) { toast("Too late to undo: the laptop already did it.", true); return; }
      await changed(); toast("Undone"); go("#/check");
    } }, "Undo");

    function card(p, isLater) {
      return h("button", { class: "box ckcard" + (isLater ? " later" : ""), onclick: () => go("#/check/" + p.id) },
        h("div", { class: "ckhead" }, h("span", { text: [p.printer, when(p.endedUtc)].filter(Boolean).join(" · ") }), isLater ? h("span", { class: "pill grey", text: "asks again " + when(p.laterUtc).replace(/^Today /, "") }) : pill(C.tag(p))),
        h("div", { class: "ckname", text: p.name }), dots(p),
        p.grams > 0 ? h("div", { class: "muted small", text: facts(p) }) : h("div", { class: "muted small", text: "The printer didn't say how many grams. Log it without filament here, or type the grams on the laptop." }));
    }
    const WORD = { log: "Log it", later: "Later", dismiss: "Dismiss" };
    function pendingCard(x) {
      const a = x.answer, p = x.print;
      const grams = p.lines.reduce((s, l, i) => a.lines.some(y => y.i === i && !y.none) ? s + l.grams : s, 0);
      const words = a.action === "later" ? "Asks again in about an hour." : a.action === "dismiss" ? "Nothing will be logged." : grams > 0 ? "Takes " + g(grams) + " off your rolls." : "Logs it without taking filament.";
      return h("div", { class: "box ckcard" }, h("div", { class: "ckhead" }, h("span", { text: "Waiting for the laptop" }), h("span", { class: "pill", text: WORD[a.action] })),
        h("div", { class: "ckrow" }, h("div", { class: "mid" }, h("div", { class: "ckname", text: p.name }), h("div", { class: "muted small", text: words })), undoButton(a.job)));
    }
    const DONE = { logged: ["logged", "ok"], already: ["already logged", "ok"], dismissed: ["dismissed", "grey"], gone: ["not waiting", "grey"], toolate: ["too late to undo", "low"], changed: ["check again", "low"], pick: ["check again", "low"], problem: ["not logged", "low"] };
    function doneRow(o) {
      const d = DONE[o.result];
      if (!d) return null;
      return h("div", { class: "duerow" }, h("div", { class: "mid" }, h("div", { text: o.title }), h("div", { class: "muted small", text: o.text })), h("span", { class: "pill " + d[1], text: d[0] }),
        o.result === "dismissed" && o.action === "dismiss" ? undoButton(o.job) : null);
    }

    function listScreen() {
      const v = C.view(store());
      const done = v.outcomes.map(doneRow).filter(Boolean).slice(0, 6);
      screen(header("To check", v.list ? plural(v.count, "print") + " · updated " + ago(v.list.updatedUtc) : "", { back: "#/home" }), h("main", null, notices(v),
        v.pending.map(pendingCard), v.waiting.map(p => card(p, false)),
        v.list && !v.waiting.length && !v.pending.length ? h("div", { class: "note", text: v.later.length ? "Nothing else to check." : "Nothing to check. 👍 New prints show here when they finish." }) : null,
        v.later.length ? h("div", { class: "cksec", text: "Later (" + v.later.length + ")" }) : null, v.later.map(p => card(p, true)),
        done.length ? h("div", { class: "box" }, h("h2", { text: "Answered in the last day" }), done) : null), tabs("home"));
    }

    async function printScreen(job) {
      const back = { back: "#/check" };
      const all = await filaments();
      const v = C.view(store()), p = v.waiting.concat(v.later).find(x => x.id === job);
      if (!p) {
        const waits = v.pending.find(x => x.answer.job === job), o = v.outcomes.find(x => x.job === job);
        screen(header(waits ? waits.print.name : o ? o.title : "To check", "", back), h("main", null, notices(v),
          waits ? pendingCard(waits) : o && DONE[o.result] ? h("div", { class: "box" }, doneRow(o)) :
            h("div", { class: "note", text: "This print isn't in the list. Either it's answered already, or the laptop hasn't sent it yet. This page looks again by itself every 15 seconds." }),
          h("button", { class: "btn ghost wide", onclick: () => go("#/check") }, "All prints to check")), tabs("home"));
        return;
      }
      const mine = picksFor[job] && picksFor[job].sig === p.sig ? picksFor[job] : (picksFor[job] = { sig: p.sig, picks: C.firstPicks(p) });
      const again = v.outcomes.find(o => o.job === job && ["changed", "pick", "problem"].includes(o.result));
      const rows = h("div"), logBtn = h("button", { class: "btn primary" }, "Log it"), hint = h("div", { class: "muted small", style: "margin:2px 4px 12px" });
      const bare = !(p.grams > 0);
      function line(l, i) {
        const pick = mine.picks[i], open = C.needsPick(l) && !pick;
        const f = all.find(x => x.id === (pick ? pick.filament : l.filament));
        const name = pick && pick.none ? "No roll: nothing is taken" : f ? f.name + " " + f.material : (pick ? pick.filament : l.filament) ? l.name || "A roll" : "No roll picked";
        const slot = pick && pick.filament !== l.filament ? "" : l.slot;
        return h("button", { class: "ckline" + (open ? " open" : ""), disabled: !(l.grams > 0), "aria-label": "Roll for " + (l.material || "this colour") + ": " + name + (open ? ", needs a look" : ""), onclick: () => pickRoll(l, i) },
          swatch(l.hex, "dot"), h("span", { class: "mid" },
            h("span", { class: "ckmat" }, l.material || "Filament", open ? h("span", { class: "pill pick", text: l.filament ? "guess" : "pick" }) : null),
            h("span", { class: "ckroll" }, f && !(pick && pick.none) ? swatch(f.hex, "dot") : null, name + (slot ? " · " + slot : "") + " ›"),
            open ? h("span", { class: "ckwhy", text: (l.why ? l.why + (/[.!?]$/.test(l.why) ? " " : ". ") : "") + (l.filament ? "Tap to confirm or change it." : "Tap to pick it.") }) : l.note ? h("span", { class: "muted small", text: l.note }) : null),
          h("span", { class: "ckg", text: l.grams > 0 ? g(l.grams) : "" }));
      }
      function draw() {
        rows.replaceChildren(...p.lines.map(line));
        const ok = C.canLog(p, mine.picks);
        logBtn.disabled = !ok;
        logBtn.textContent = bare ? "Log without filament" : "Log it";
        hint.textContent = bare ? "Puts it in the print log and takes nothing off your rolls. To type the grams, use the laptop." : ok ? "The laptop logs it and takes the grams off these rolls." : "Log it turns on when every orange colour has a roll (or “No roll”).";
      }
      function pickRoll(l, i) {
        const options = h("div", { class: "ckopts" });
        let text = "";
        const choose = pick => { mine.picks[i] = pick; picker.close(); draw(); };
        const left = f => { const o = f.open.filter(x => x.grams !== null).sort((a, b) => a.grams - b.grams)[0]; return o ? Math.round(o.grams).toLocaleString() + " g left" : f.unopened ? f.unopened + " unopened" : f.total ? "amount not set" : "none left"; };
        const row = x => h("button", { class: "lrow" + (mine.picks[i] && mine.picks[i].filament === x.f.id ? " on" : ""), onclick: () => choose({ filament: x.f.id, none: false }) }, swatch(x.f.hex),
          h("span", { class: "mid" }, h("span", { class: "n", text: x.f.name }), h("span", { class: "s", text: [x.f.material, x.slot || "in storage", left(x.f)].join(" · ") })),
          x.f.id === l.filament && l.guess ? h("span", { class: "pill pick", text: "guess" }) : x.closest ? h("span", { class: "muted small", text: "closest colour" }) : null);
        function fill() {
          const r = C.rolls(v.list, p, l, all, text);
          options.replaceChildren(...[r.loaded.length ? h("div", { class: "cksec", text: "Loaded on " + p.printer }) : null, ...r.loaded.map(row),
            r.other.length ? h("div", { class: "cksec", text: text || !l.material ? "Other rolls" : "Other " + l.material.split(" ")[0] + " rolls" }) : null, ...r.other.map(row),
            !r.loaded.length && !r.other.length ? h("div", { class: "muted", style: "padding:10px 0", text: "No roll matches." }) : null,
            h("button", { class: "lrow", onclick: () => choose({ filament: null, none: true }) }, h("span", { class: "mid muted", text: "No roll: don't take grams for this colour" }))].filter(Boolean));
        }
        fill();
        const picker = sheet("Roll for " + (l.material || "this colour") + " · " + g(l.grams),
          h("div", { class: "muted small", style: "display:flex;align-items:center;gap:6px;margin-bottom:10px" }, "Colour in the file", swatch(l.hex, "dot"), l.hex),
          searchBox("Search all rolls…", "", t => { text = t; fill(); }), options,
          h("div", { class: "muted small", style: "margin-top:8px", text: "This doesn't change what's loaded in Machines." }),
          h("button", { class: "btn ghost wide", style: "margin-top:10px", onclick: () => picker.close() }, "Cancel"));
      }
      const send = (act, words) => async () => { act(); delete picksFor[job]; await changed(); toast(words); go("#/check"); };
      logBtn.addEventListener("click", send(() => C.log(store(), p, v.list.bridge, mine.picks), "Saved for the laptop. Undo is in the list."));
      screen(header(p.name, [p.printer, when(p.endedUtc)].filter(Boolean).join(" · "), back), h("main", null, notices(v),
        again ? h("div", { class: "note warn", text: again.text }) : null,
        h("div", { style: "color:var(--soft);margin:0 4px 10px", text: facts(p) || "Grams unknown" }),
        p.approved ? h("div", { class: "note", text: "You tapped Log it on the alert. The laptop logs it by itself when every roll is sure; or finish it here." }) : null,
        p.lines.length ? h("div", { class: "box ckbox" }, rows) : null, hint,
        h("div", { class: "btns" }, logBtn,
          h("button", { class: "btn ghost", onclick: send(() => C.later(store(), p, v.list.bridge), "OK, later") }, "Later"),
          h("button", { class: "btn ghost", onclick: send(() => C.dismiss(store(), p, v.list.bridge), "Dismissed. Nothing is logged. Undo is in the list.") }, "Dismiss")),
        h("div", { class: "muted small", style: "margin:12px 4px", text: "Later asks again in about an hour. Dismiss hides it and logs nothing. Grams can only be changed on the laptop." })), tabs("home"));
      draw();
    }

    function homeTile() {
      const n = C.view(store()).count;
      return h("button", { class: "box cktile" + (n ? " due" : ""), onclick: () => go("#/check") }, h("span", { class: "mid", text: "To check" }), h("span", { class: n ? "pill low" : "muted small", text: n ? n + " waiting" : "nothing waiting" }), h("span", { class: "muted", text: "›" }));
    }
    return { listScreen, printScreen, homeTile };
  };
})(typeof self !== "undefined" ? self : globalThis);
