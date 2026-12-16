// MakerVault Mobile — the phone's own answers to the screens (Stage 12). The Stage 10/11 phone pages asked the laptop
// (/api/...); MakerVault Mobile answers the same questions from its synced copy of the library, so it works anywhere,
// even offline. Every change is a plain edit of the copy; the sync engine turns it into change notes.
"use strict";
(function (root) {
  const E = root.MVEngine;

  // ------------------------------------------------------------------ rules ported from MakerVault.Core
  const COMMON_MATERIALS = ["PLA", "PLA Basic", "PLA Matte", "PLA Silk", "PLA Silk Dual", "PLA+", "PLA-CF", "PLA Sparkle", "PLA Marble", "PLA Wood", "PLA Gradient", "Support for PLA",
    "PETG", "PETG-HF", "PETG-CF", "PETG Translucent", "TPU 95A", "TPU 90A", "TPU 85A", "TPU for AMS", "ABS", "ABS-GF", "ASA", "PC", "PA-CF", "PVA"];
  const COMMON_BRANDS = ["Bambu Lab", "Elegoo", "eSun", "Polymaker", "Sunlu", "Overture", "Prusament", "Hatchbox", "Jayo", "Kingroon", "Creality", "Anycubic", "Snapmaker", "E3D", "Eryone", "Geeetech", "Giantarm"];
  const LOW_PERCENT = 10, LOW_GRAMS = 100, MAX_GRAMS = 20000, MAX_UNOPENED = 9999, MAX_OPEN = 999, MAX_NOTES = 2000, DEFAULT_ROLL_GRAMS = 1000;
  const KNOWN = [["pine green", "#0B5C4E"], ["sea green", "#2E8B6F"], ["forest green", "#1F5A2E"], ["hunter green", "#2B5B3A"], ["olive green", "#6B7A2E"], ["mint", "#8FD9B6"],
    ["lime", "#8FD13A"], ["sky blue", "#6CC4F0"], ["light blue", "#8CC8F2"], ["dark blue", "#1B2F7A"], ["navy", "#1B2A5C"], ["marine blue", "#1D3F8F"],
    ["cobalt blue", "#2547B8"], ["royal blue", "#2A4FCC"], ["azure", "#3FA9F5"], ["cyan", "#0EA5D8"], ["turquoise", "#1FB5AE"], ["teal", "#14857F"],
    ["sky grey", "#A9B4BF"], ["sky gray", "#A9B4BF"], ["dark grey", "#45494F"], ["dark gray", "#45494F"], ["light grey", "#C3C8CE"], ["light gray", "#C3C8CE"],
    ["charcoal", "#33363B"], ["silver", "#BFC4CA"], ["ash", "#9DA2A8"], ["gold", "#C9A23A"], ["bronze", "#A0703C"], ["copper", "#B8693B"],
    ["sunflower yellow", "#F2B705"], ["lemon yellow", "#F2EA3A"], ["yellow", "#F5D90A"], ["orange", "#F07A1E"], ["red", "#D3262E"], ["fire engine red", "#CE1F26"],
    ["magenta", "#D6278A"], ["light pink", "#F2B6C6"], ["pink", "#EE7FAF"], ["purple", "#7A3FB5"], ["violet", "#8A4FD6"], ["lavender", "#B9A4E0"],
    ["cocoa brown", "#6B4330"], ["latte brown", "#A87C5B"], ["red brown", "#7B3B2A"], ["brown", "#7A5032"], ["beige", "#D9C7A5"], ["tan", "#C8A97E"],
    ["skin", "#E5B99A"], ["wood", "#B08A5E"], ["ivory", "#F4EEDC"], ["white", "#F2F2F2"], ["black", "#1B1B1B"], ["grey", "#8A8F96"], ["gray", "#8A8F96"],
    ["green", "#2E9E44"], ["blue", "#1F5FD1"], ["gilded rose", "#D79A8A"], ["galaxy purple", "#4B2A6E"], ["marble", "#D8D6D2"], ["macaron", "#E9B8C9"],
    ["hot pink", "#E8338A"], ["dark green", "#1E5E32"], ["royal purple", "#5B2C9E"], ["dark turquoise", "#12807A"], ["desert tan", "#C9A878"],
    ["midnight blaze", "#3A2A6E"], ["blue hawaii", "#1E9BD7"], ["arctic whisper", "#CFE6F2"], ["translucent", "#D7E4EE"], ["support", "#E6E2D3"], ["nebula", "#3B2D5C"]];
  const title = s => s.replace(/\b\w/g, c => c.toUpperCase());
  const COLOUR_NAMES = [...new Set(KNOWN.map(k => title(k[0])).filter(n => !["Translucent", "Support", "Gray", "Sky Gray", "Dark Gray", "Light Gray"].includes(n)))].sort();
  function guessColour(name) {
    const words = (name || "").toLowerCase().split(/[ \/\-_,()?&+]+/).filter(Boolean);
    const before = words.length;
    const kept = words.filter(w => !["translucent", "transparent", "clear"].includes(w));
    const translucent = kept.length !== before;
    const text = " " + kept.join(" ") + " ";
    let best = null;
    for (const [n, hex] of KNOWN) {
      const at = text.indexOf(" " + n + " ");
      if (at < 0) continue;
      if (!best || at < best.at || (at === best.at && n.length > best.n.length)) best = { at, n, hex };
    }
    if (!best) return translucent ? "#D7E4EE" : "#8A8F96";
    if (!translucent) return best.hex;
    const c = i => parseInt(best.hex.substr(i, 2), 16), p = i => Math.round(c(i) * 0.65 + 255 * 0.35).toString(16).toUpperCase().padStart(2, "0");
    return "#" + p(1) + p(3) + p(5);
  }
  // Stage 17: Bambu Lab's official colours (bambu-colours.js): [material, spool-label code, name, colour].
  const BAMBU = () => (root.MVBambuColours || []);
  const bambuKey = m => String(m || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  function bambuFind(name, material) {
    const n = clean(name).toLowerCase();
    if (!n) return null;
    const hits = BAMBU().filter(b => b[2].toLowerCase() === n);
    if (!hits.length) return null;
    const k = bambuKey(material);
    return hits.find(b => k && bambuKey(b[0]) === k) || hits.find(b => k && materialGroup(b[0]) === materialGroup(material)) || hits[0];
  }
  const bambuByCode = code => BAMBU().find(b => b[1] === String(code || "").trim()) || null;
  const bambuFor = material => { const k = bambuKey(material); return k ? BAMBU().filter(b => bambuKey(b[0]) === k).sort((a, b) => a[2].localeCompare(b[2])) : []; };
  // Stage 28: other brands' own colours (brand-colours.js, SpoolmanDB): [brand, line, name, "#RRGGBB" or "#A;#B"].
  // Same rules as the laptop's BrandColours (MakerVault.Core/Stage28.cs).
  const BRANDS = () => (root.MVBrandColours || []);
  const brandKey = b => { const k = String(b || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return k.length > 4 && k.endsWith("3D") ? k.slice(0, -2) : k; };
  const lineKey = l => String(l || "").toUpperCase().replace(/[^A-Z0-9+]/g, "");
  const isBambu = b => /bambu/i.test(b || "");
  // the laptop's FilamentRules.MaterialGroup
  function lineGroup(m) {
    m = String(m || "").toUpperCase();
    if (/SUPPORT|\bPVA\b|\bBVOH\b|\b(PLA|PETG|ABS)-S\b/.test(m)) return "Support";
    for (const g of ["PETG", "TPU", "ASA", "ABS", "PLA", "PC"]) if (m.includes(g)) return g;
    return "Other";
  }
  let brandIndex = null;
  function brandFor(brand) {
    if (isBambu(brand)) return [];
    if (!brandIndex) { brandIndex = new Map(); for (const c of BRANDS()) { const k = brandKey(c[0]); if (!brandIndex.has(k)) brandIndex.set(k, []); brandIndex.get(k).push(c); } }
    return brandIndex.get(brandKey(brand)) || [];
  }
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });
  function brandLines(brand) {
    const order = ["PLA", "PETG", "ABS", "ASA", "TPU", "PC", "Support", "Other"], seen = new Map();
    for (const c of brandFor(brand)) if (!seen.has(c[1].toUpperCase())) seen.set(c[1].toUpperCase(), c[1]);
    return [...seen.values()].sort((a, b) => order.indexOf(lineGroup(a)) - order.indexOf(lineGroup(b)) || byName(a, b));
  }
  function brandLineFor(brand, material) {
    const all = brandFor(brand);
    if (!all.length) return null;
    const k = lineKey(material), counts = new Map();
    for (const c of all) counts.set(c[1], (counts.get(c[1]) || 0) + 1);
    const lines = [...counts.entries()];
    const same = k && lines.find(([l]) => lineKey(l) === k);
    if (same) return same[0];
    const starts = lines.filter(([l]) => k && lineKey(l).startsWith(k)).sort((a, b) => b[1] - a[1]);
    if (starts.length) return starts[0][0];
    const g = lineGroup(material);
    const group = lines.filter(([l]) => g !== "Other" && lineGroup(l) === g).sort((a, b) => b[1] - a[1]);
    return group.length ? group[0][0] : brandLines(brand)[0];
  }
  const brandForLine = (brand, line) => { const k = lineKey(line); return brandFor(brand).filter(c => lineKey(c[1]) === k).sort((a, b) => byName(a[2], b[2])); };
  function brandSearch(brand, words, max) {
    const parts = String(words || "").toLowerCase().split(/\s+/).filter(Boolean);
    const pool = brand == null ? BRANDS() : brandFor(brand);
    return pool.filter(c => { const t = (c[0] + " " + c[1] + " " + c[2]).toLowerCase(); return parts.every(p => t.includes(p)); })
      .sort((a, b) => byName(a[0], b[0]) || byName(a[1], b[1]) || byName(a[2], b[2])).slice(0, max || 80);
  }
  // { colour: [brand, line, name, hexes], hex, exact } or null — the brand's own colour for this name
  function brandFind(brand, material, name) {
    const n = clean(name).toLowerCase();
    if (!n) return null;
    const hits = brandFor(brand).filter(c => c[2].toLowerCase() === n);
    if (!hits.length) return null;
    const k = lineKey(material);
    const exact = k && hits.find(c => lineKey(c[1]) === k);
    if (exact) return { colour: exact, hex: exact[3].split(";")[0], exact: true };
    const g = lineGroup(material);
    const near = hits.filter(c => lineGroup(c[1]) === g)
      .sort((a, b) => (k && lineKey(b[1]).startsWith(k)) - (k && lineKey(a[1]).startsWith(k)) || a[1].length - b[1].length || byName(a[1], b[1]))[0];
    return near ? { colour: near, hex: near[3].split(";")[0], exact: false } : null;
  }
  // Same rule as the laptop's BambuColours.Guess: another brand's own colour when its list has the name (Stage 28);
  // Bambu's own colour for a Bambu filament with an official name, otherwise the usual guess; a name the guesser
  // doesn't know (e.g. "Rosewood") still gets Bambu's colour of that name.
  function colourFor(name, material, brand) {
    const own = brandFind(brand, material, name);
    if (own) return own.hex;
    const b = bambuFind(name, material);
    if (b && /bambu/i.test(brand || "")) return b[3];
    const g = guessColour(name);
    return g !== "#8A8F96" || !b ? g : b[3];
  }
  function materialGroup(m) {
    m = (m || "").toUpperCase();
    for (const g of ["PETG", "TPU", "ASA", "ABS", "PLA", "PC"]) if (m.includes(g)) return g;
    return "Other";
  }
  const clean = s => (s || "").split(/\s+/).filter(Boolean).join(" ");
  const diameterText = d => (Math.round(Number(d) * 100) / 100).toFixed(2);
  const nameKey = (m, b, c, d) => [clean(m).toUpperCase(), clean(b).toUpperCase(), clean(c).toUpperCase(), diameterText(d)].join("\u001F");
  const isHex = h => /^#[0-9A-Fa-f]{6}$/.test(h || "");
  const int = s => { const n = parseInt(s, 10); return isNaN(n) ? 0 : n; };
  const now = () => new Date().toISOString();
  const cleanCode = code => { const c = (code || "").replace(/[\u0000-\u001f\u007f]/g, "").trim(); return c.length === 0 || c.length > 200 ? null : c; };
  const GUID = "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})";
  const parseLabel = (code, prefix) => { const m = new RegExp("^" + prefix + GUID + "$", "i").exec((code || "").trim()); return m ? m[1].toLowerCase() : null; };

  class ApiError extends Error { constructor(status, message, data) { super(message); this.status = status; this.data = data; } }
  const fail = (status, message, data) => { throw new ApiError(status, message, data); };

  // Stage 16: "Chain links v3.gcode.3mf" → "Chain links v3"
  const titleFrom = name => clean(String(name || "").replace(/\.gcode\.3mf$/i, "").replace(/\.3mf$/i, "").replace(/[_]+/g, " "));
  // The printer a file was sliced for ("Bambu Lab H2C") → the machine with that model in its name.
  const modelKey = t => String(t || "").toLowerCase().replace(/bambu\s*lab|snapmaker|prusa\s*research|creality|\(.*?\)|\d+(\.\d+)?\s*mm\s*nozzle|nozzle/g, " ").replace(/[^a-z0-9]+/g, "");
  function machineFor(printer, machines) {
    const k = modelKey(printer);
    if (!k) return null;
    return machines.find(m => modelKey(m.name) === k) || machines.find(m => { const n = modelKey(m.name); return n && (n.includes(k) || k.includes(n)); }) || null;
  }
  const matKey = m => String(m || "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
  const rgb = h => isHex(h) ? [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)) : [128, 128, 128];
  const colourGap = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)); };
  /**
   * Stage 16: which loaded slot (or other filament) each of the file's filaments is. Same material first (PLA ↔ PLA
   * Basic counts), then the closest colour; each slot is used once. Lines with no good match come back empty to pick.
   *   lines: [{material, hex}]  slots: [{label, filament:{id, material, hex}}]  all: [{id, material, hex}]
   */
  function matchSliced(lines, slots, all, loadedOnly) {
    const used = new Set();
    const same = (a, b) => { const x = matKey(a), y = matKey(b); return x && y && (x === y || x.startsWith(y) || y.startsWith(x) || materialGroup(a) === materialGroup(b) && materialGroup(a) !== "Other"); };
    return lines.map(l => {
      const loaded = slots.filter(x => x.filament && !used.has(x.label) && same(x.filament.material, l.material))
        .map(x => ({ x, d: colourGap(x.filament.hex, l.hex) })).sort((p, q) => p.d - q.d)[0];
      // Stage 17: with a printer picked, "the same colour" is tighter (yellow isn't the gold silk in A2).
      if (loaded && loaded.d <= (loadedOnly ? 60 : 150)) { used.add(loaded.x.label); return { slot: loaded.x.label, filament: loaded.x.filament.id }; }
      // Stage 17 note 11: with a printer picked, only what's loaded is matched; the rest is left for Mike to pick.
      if (loadedOnly) return { slot: null, filament: null, notLoaded: true };
      const other = all.filter(f => same(f.material, l.material)).map(f => ({ f, d: colourGap(f.hex, l.hex) })).sort((p, q) => p.d - q.d)[0];
      return { slot: null, filament: other && other.d <= 150 ? other.f.id : null };
    });
  }

  function createApi(getStore, changed, info) {
    // A phone set up before Stage 14 has no table yet for supply barcodes / makers: start them empty.
    const T = name => { const st = getStore(); return st.tables[name] || (st.tables[name] = {}); };
    const rollGrams = id => { const r = T("filament_roll_grams")[id]; return r ? int(r.grams) : DEFAULT_ROLL_GRAMS; };
    // Stage 19: grams left on a roll (FilamentRules.GramsLeft / PercentFromGrams / WithGrams in MakerVault.Core, same sums).
    // The exact grams (filament_roll_left) count only while the roll's percent is still the one they were written with.
    const pctFromGrams = (g, full) => g <= 0 ? 0 : Math.min(100, Math.max(1, Math.floor(g * 100 / Math.max(1, full) + 0.5)));
    function gramsLeft(r, full) {
      const p = int(r.percent_left);
      if (p < 0) return null;
      const x = T("filament_roll_left")[r.id];
      if (x && int(x.at_percent) === p) return int(x.tenths) / 10;
      return Math.round(p * Math.max(1, full) / 100 * 10) / 10;
    }
    function setGrams(r, g, full) {
      g = Math.round(Math.min(MAX_GRAMS, Math.max(0, Number(g) || 0)) * 10) / 10;
      const p = pctFromGrams(g, full);
      r.percent_left = String(p);
      T("filament_roll_left")[r.id] = { roll_id: r.id, filament_id: r.filament_id, tenths: String(Math.round(g * 10)), at_percent: String(p) };
    }
    const dropGrams = rid => { delete T("filament_roll_left")[rid]; };
    const gText = g => g == null ? "?" : g > 0 && g < 0.5 ? "<1 g" : Math.round(g).toLocaleString() + " g";

    function filament(row) {
      const rolls = Object.values(T("filament_open_rolls")).filter(r => r.filament_id === row.id).sort((a, b) => int(a.position) - int(b.position));
      const full = rollGrams(row.id);
      const open = rolls.map(r => ({ id: r.id, percent: int(r.percent_left) < 0 ? null : int(r.percent_left), grams: gramsLeft(r, full) }));
      const unopened = int(row.unopened);
      const spool = T("filament_spool_grams")[row.id];
      return {
        id: row.id, name: row.brand ? row.brand + " " + row.colour : row.colour, material: row.material, brand: row.brand, colour: row.colour, hex: row.color_hex,
        diameter: row.diameter_mm, notes: row.notes || "", unopened, open, total: unopened + open.length, group: materialGroup(row.material),
        full, spool: spool ? int(spool.grams) : null,
        low: open.some(o => o.grams !== null && o.grams <= LOW_GRAMS), confirm: open.some(o => o.percent === null) || /confirm/i.test(row.notes || ""),
        // Stage 17: starred, no rolls left (info kept), and the spool tags on each roll.
        favourite: !!T("filament_favourites")[row.id], out: unopened + open.length === 0, tags: rollTags(row.id),
      };
    }
    // Stage 17: spool tags (RFID sets and single tags) on this filament's rolls. roll null = on an unopened roll.
    function setOut(sid) { const st = sid && T("tag_sets")[sid]; return st ? { id: st.id, number: int(st.number), material: st.orig_material, colour: st.orig_colour, hex: st.orig_hex, retired: st.retired === "1" } : null; }
    function rollTags(fid) {
      const rolls = T("filament_open_rolls");
      return Object.values(T("roll_tags")).filter(t => t.filament_id === fid).sort((a, b) => (a.code < b.code ? -1 : 1))
        .map(t => ({ code: t.code, kind: t.kind, set: setOut(t.set_id), roll: t.roll_id && rolls[t.roll_id] ? t.roll_id : null }));
    }
    // Tags on "an unopened roll" of a filament with fewer unopened rolls than that move to its untagged open rolls
    // (newest first): that roll was opened somewhere that didn't ask. Same as the laptop's ReconcileTags.
    function reconcileTags(fid) {
      const row = T("filaments")[fid];
      if (!row) return;
      const groups = {};
      for (const t of Object.values(T("roll_tags")).filter(t => t.filament_id === fid && !t.roll_id).sort((a, b) => (a.updated_utc < b.updated_utc ? -1 : 1))) (groups[t.set_id || t.code] = groups[t.set_id || t.code] || []).push(t);
      const list = Object.values(groups);
      const extra = list.length - int(row.unopened);
      if (extra <= 0) return;
      const tagged = new Set(Object.values(T("roll_tags")).filter(t => t.filament_id === fid && t.roll_id).map(t => t.roll_id));
      const free = Object.values(T("filament_open_rolls")).filter(r => r.filament_id === fid && !tagged.has(r.id)).sort((a, b) => int(b.position) - int(a.position));
      list.slice(0, extra).forEach(g => { const r = free.shift(); if (r) g.forEach(t => { t.roll_id = r.id; t.updated_utc = now(); }); });
    }
    const filaments = () => Object.values(T("filaments")).sort((a, b) => (a.name_key < b.name_key ? -1 : 1)).map(filament);
    // Stage 14: "name" is the full name (maker + model + name, e.g. "Bambu Lab H2C Hotend 0.4 mm"); baseName is the item's own name.
    const fullName = (maker, model, name) => [maker, model].map(p => clean(p)).filter(p => p && !clean(name).toLowerCase().startsWith(p.toLowerCase())).concat([clean(name)]).filter(Boolean).join(" ");
    const supply = x => {
      const q = int(x.quantity), w = int(x.warn_below);
      const m = T("supply_makers")[x.id] || {};
      const dr = x.drawer_id && T("supply_drawers")[x.drawer_id];
      return { id: x.id, drawer: x.drawer_id, drawerName: dr ? dr.name : "", name: fullName(m.maker, m.model, x.name), baseName: x.name, maker: m.maker || "", model: m.model || "",
        category: x.category, size: x.size || "", quantity: q, warnBelow: w, low: w > 0 && q < w, out: q === 0, notes: x.notes || "", buyUrl: x.buy_url || "" };
    };
    const supplies = () => Object.values(T("supplies")).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })).map(supply);
    const drawers = () => Object.values(T("supply_drawers")).sort((a, b) => int(a.position) - int(b.position) || a.name.localeCompare(b.name));

    function have(f) {
      if (f.unopened === 0 && f.open.length > 0 && f.open.every(o => o.percent === null)) return null;
      const rg = rollGrams(f.id);
      return f.open.reduce((s, o) => s + (o.grams || 0), 0) + f.unopened * rg;
    }
    function toPrint() {
      const items = Object.values(T("to_print")).sort((a, b) => int(a.position) - int(b.position));
      const lines = Object.values(T("to_print_filament"));
      const machines = T("machines");
      const byId = Object.fromEntries(filaments().map(f => [f.id, f]));
      const out = items.map(i => {
        const mine = lines.filter(l => l.item_id === i.id).sort((a, b) => int(a.line) - int(b.line));
        const copies = int(i.copies) || 1;
        return {
          id: i.id, title: i.title, file: i.file_name || "", plates: i.plates || "", copies, machine: (machines[i.machine_id] || {}).name || "", reprint: i.reprint === "1",
          note: i.reprint === "1" && i.reprint_note ? i.reprint_note : i.note || "", colours: mine.map(l => l.color_hex), grams: mine.reduce((s, l) => s + Number(l.grams || 0) * copies, 0),
          lines: mine.map(l => ({ material: l.material, hex: l.color_hex, grams: Number(l.grams || 0) * copies, filament: l.filament_id })),
        };
      });
      const need = {};
      for (const i of out) for (const l of i.lines) {
        const f = l.filament && byId[l.filament];
        const k = f ? f.id : l.material + l.hex;
        need[k] = need[k] || { name: f ? f.name + " " + f.material : (l.material || "Filament") + " " + l.hex + " (no roll picked)", hex: l.hex, grams: 0, have: f ? have(f) : null };
        need[k].grams += l.grams;
      }
      const needed = Object.values(need).filter(n => n.grams > 0).map(n => Object.assign(n, { grams: Math.round(n.grams * 10) / 10, enough: n.have != null && n.have >= n.grams }));
      return { items: out, needed };
    }

    function changeFilament(id, change) {
      const row = T("filaments")[id];
      if (!row) fail(404, "That filament is not in your list any more.");
      const result = change(row);
      if (result !== false) { row.updated_utc = now(); changed("filament"); }
      return { filament: filament(row) };
    }

    function takeGrams(f, grams, rollId) {
      // FilamentUse.Take: least-left open roll first, then the next; opens an unopened roll only when nothing is left.
      // Stage 19: exact grams (to 0.1 g); each take also keeps its whole percent (rounded up) for older devices.
      const rg = Math.max(1, rollGrams(f.id));
      const want = Math.round(Math.max(0, Number(grams) || 0) * 10) / 10;
      let left = want;
      const pctOf = g => g <= 0 ? 0 : Math.ceil(Math.round(g / rg * 100 * 1000) / 1000);
      const rolls = Object.values(T("filament_open_rolls")).filter(r => r.filament_id === f.id).sort((a, b) => int(a.position) - int(b.position));
      const row = T("filaments")[f.id];
      const takes = [];
      const has = r => { const g = gramsLeft(r, rg); return g === null ? 0 : g; };
      const from = r => {
        const before = has(r);
        const taken = Math.round(Math.min(left, before) * 10) / 10;
        setGrams(r, before - taken, rg);
        left = Math.round((left - taken) * 10) / 10;
        if (taken > 0) takes.push({ roll: r.id, percent: pctOf(taken), grams: taken, opened: !!r._opened });
      };
      const open = () => {
        row.unopened = String(int(row.unopened) - 1);
        const id = E.newId();
        const pos = rolls.reduce((m, r) => Math.max(m, int(r.position)), -1) + 1;
        const r = { id, filament_id: f.id, position: String(pos), percent_left: "100", _opened: true };
        T("filament_open_rolls")[id] = r; rolls.push(r);
        setGrams(r, rg, rg);
        return r;
      };
      if (left > 0 && rollId === "new" && int(row.unopened) > 0) from(open());
      else if (left > 0 && rollId) { const r = rolls.find(x => x.id === rollId && has(x) > 0); if (r) from(r); }
      let guard = 0;
      while (left > 0 && guard++ < 2000) {
        const r = rolls.filter(x => has(x) > 0).sort((a, b) => has(a) - has(b))[0];
        if (r) { from(r); continue; }
        if (int(row.unopened) > 0 && rolls.length < MAX_OPEN) { open(); continue; }
        break;
      }
      for (const r of rolls) delete r._opened;
      row.updated_utc = now();
      reconcileTags(f.id);
      return { grams: want, percent: pctOf(want), short: left, takes };
    }

    function lookup(code) {
      const c = cleanCode(code);
      if (!c) fail(400, "Nothing was scanned.");
      const drawer = parseLabel(c, "MVD1:");
      if (drawer) return T("supply_drawers")[drawer] ? { found: false, drawer, code: c } : { found: false, label: true, code: c, message: "This drawer label is for a drawer that's no longer in your supplies." };
      const labelled = parseLabel(c, "MVF1:");
      if (labelled) {
        const row = T("filaments")[labelled];
        return row ? { found: true, via: "label", code: c, filament: filament(row) } : { found: false, label: true, code: c, message: "This Maker Control Panel label is for a filament that's no longer in your list." };
      }
      if (/^MVF1:/i.test(c)) return { found: false, label: true, code: c, message: "This Maker Control Panel label can't be read. Print a new one on the laptop." };
      // Stage 23: a sticker on a machine slot opens "What's in <slot> now?".
      const st = T("slot_tags")[c];
      if (st) {
        const m = T("machines")[st.machine_id];
        const row = m && Object.values(T("machine_slots")).find(x => x.machine_id === m.id && int(x.slot) === int(st.slot));
        if (row) return { found: true, via: "slot", kind: "slot", code: c, machine: m.id, machineName: m.name, slot: int(st.slot), label: row.label };
        return { found: false, label: true, code: c, message: "This sticker was on a slot that's no longer in Machines. Set up slot tags again." };
      }
      // Stage 17: a spool tag on one roll answers first; a tag of a kept set that's on no roll says so.
      const rt = T("roll_tags")[c];
      if (rt) {
        const set = setOut(rt.set_id);
        const fr = rt.filament_id && T("filaments")[rt.filament_id];
        if (fr) { const roll = rt.roll_id && T("filament_open_rolls")[rt.roll_id] ? rt.roll_id : null; return { found: true, via: "tag", kind: "filament", code: c, filament: filament(fr), roll, set, unopened: !roll }; }
        if (set) return { found: false, freeSet: set, code: c };
      }
      const known = T("filament_barcodes")[c];
      const row = known && T("filaments")[known.filament_id];
      if (row) return { found: true, via: "barcode", kind: "filament", code: c, filament: filament(row) };
      const sb = T("supply_barcodes")[c];
      const item = sb && T("supplies")[sb.supply_id];
      return item ? { found: true, via: "barcode", kind: "supply", code: c, supply: supply(item) } : { found: false, label: false, code: c };
    }

    // Stage 14: barcodes for supplies.
    const SUPPLY_CATEGORIES = ["Magnets", "Bearings", "Hotends & nozzles", "Fasteners", "Replacement parts", "Electronics", "Maintenance", "Packaging", "Other"];
    function ownLabel(c) {
      if (/^MVF1:/i.test(c)) return "That is a Maker Control Panel filament label; it already points at its filament.";
      if (/^MVD1:/i.test(c)) return "That is a Maker Control Panel drawer label; it already opens its drawer.";
      return null;
    }
    function setSupplyBarcode(code, supplyId) {
      const c = cleanCode(code);
      if (!c) fail(400, "A barcode must be 1 to 200 characters.");
      const own = ownLabel(c); if (own) fail(400, own);
      if (!T("supplies")[supplyId]) fail(404, "That item is not in your supplies any more.");
      const old = T("supply_barcodes")[c];
      if (old && old.supply_id === supplyId) return;
      if (Object.values(T("supply_barcodes")).filter(b => b.supply_id === supplyId).length >= 20) fail(400, "Up to 20 barcodes per item.");
      delete T("filament_barcodes")[c];
      if (T("roll_tags")[c] && !T("roll_tags")[c].set_id) delete T("roll_tags")[c]; // Stage 17: re-teaching a tag to a supply
      delete T("slot_tags")[c]; // Stage 23
      T("supply_barcodes")[c] = { code: c, supply_id: supplyId, added_utc: now(), added_by: clean(((info && info()) || {}).phone || "Phone").slice(0, 80) };
      changed("supplies");
    }
    function supplyBarcodes(id) {
      return Object.values(T("supply_barcodes")).filter(b => b.supply_id === id).sort((a, b) => (a.added_utc < b.added_utc ? -1 : 1)).map(b => ({ code: b.code, addedBy: b.added_by || "", added: b.added_utc }));
    }
    function saveSupply(body, id) {
      const name = clean(body.name).slice(0, 100);
      if (!name) fail(400, "Give the item a name (up to 100 characters).");
      const maker = clean(body.maker), model = clean(body.model), size = clean(body.size), notes = (body.notes || "").trim(), buy = clean(body.buyUrl);
      if (maker.length > 60 || model.length > 60) fail(400, "Maker and model: up to 60 characters each.");
      if (size.length > 60 || notes.length > 2000) fail(400, "That's too long.");
      const quantity = body.quantity == null ? 0 : int(body.quantity), warn = body.warnBelow == null ? 0 : int(body.warnBelow);
      if (quantity < 0 || quantity > 1000000 || String(body.quantity == null ? 0 : body.quantity).trim() === "") fail(400, "How many: 0 to 1,000,000.");
      if (warn < 0 || warn > 1000000) fail(400, "Warn below: 0 to 1,000,000.");
      let link = buy;
      if (link && !/^[a-z]+:\/\//i.test(link)) link = "https://" + link;
      if (link && !/^https?:\/\/[^\s]+$/i.test(link)) fail(400, "The shop link must start with https://");
      if (link.length > 1000) fail(400, "The shop link is too long.");
      const category = clean(body.category).slice(0, 40) || "Other";
      const drawer = body.drawer && T("supply_drawers")[body.drawer] ? body.drawer : null;
      const t = now();
      if (!id) {
        if (Object.keys(T("supplies")).length >= 20000) fail(400, "Up to 20,000 items.");
        id = E.newId();
        T("supplies")[id] = { id, drawer_id: drawer, name, category, size, quantity: String(quantity), warn_below: String(warn), buy_url: link, notes, created_utc: t, updated_utc: t };
      } else {
        const x = T("supplies")[id];
        if (!x) fail(404, "That item is not in your supplies any more.");
        Object.assign(x, { drawer_id: drawer, name, category, size, warn_below: String(warn), buy_url: link, notes, updated_utc: t });
      }
      if (maker || model) T("supply_makers")[id] = { supply_id: id, maker, model };
      else delete T("supply_makers")[id];
      changed("supplies");
      return id;
    }

    function setBarcode(code, filamentId) {
      const c = cleanCode(code);
      if (!c) fail(400, "A barcode must be 1 to 200 characters.");
      if (/^MVF1:/i.test(c)) fail(400, "That is a Maker Control Panel label; it already points at its filament.");
      if (!T("filaments")[filamentId]) fail(404, "That filament is not in your list any more.");
      const old = T("filament_barcodes")[c];
      if (old && old.filament_id === filamentId) return;
      delete T("supply_barcodes")[c]; // one code points at one thing
      delete T("slot_tags")[c];
      T("filament_barcodes")[c] = { code: c, filament_id: filamentId, added_utc: now() };
      changed("filament");
    }

    function logPrint(body) {
      const store = getStore();
      const titleText = clean(body.title).slice(0, 200);
      if (!titleText) fail(400, "Give the print a name.");
      const copies = Math.max(1, Math.min(1000, int(body.copies) || 1));
      const outcome = ["done", "failed", "cancelled"].includes(body.outcome) ? body.outcome : "done";
      const percent = outcome === "done" ? 100 : Math.max(0, Math.min(100, int(body.percent)));
      const lines = (body.lines || []).filter(l => Number(l.grams) > 0).slice(0, 32);
      const id = E.newId();
      const machine = body.machine && T("machines")[body.machine] ? body.machine : null;
      // Stage 16: logged from a sliced 3MF (Log a print › From a file): the file and plate are remembered like on the laptop,
      // so the plate shows "logged already" everywhere and Printed before groups it with the laptop's prints of that file.
      const sf = body.file && body.file.key && T("sliced_files")[body.file.key] ? T("sliced_files")[body.file.key] : null;
      const platesNo = sf ? [...new Set((body.file.plates || []).map(int).filter(n => n > 0))].sort((x, y) => x - y).slice(0, 64) : [];
      const project = body.project && T("projects")[body.project] ? body.project : sf && sf.project_id && T("projects")[sf.project_id] ? sf.project_id : null;
      const total = lines.reduce((s, l) => s + Number(l.grams), 0);
      const nowText = now();
      T("print_jobs")[id] = { id, project_id: project, machine_id: machine, title: titleText, file_name: sf ? clean(sf.name).slice(0, 260) : "", plates: platesNo.join(", "), copies: String(copies), outcome, percent: String(percent), reason: clean(body.reason || "").slice(0, 200),
        minutes: String(Math.max(0, Math.min(60 * 24 * 30, Math.round(Number(body.minutes) || 0)))), grams: String(Math.round(total * 100) / 100), source: sf ? "3mf" : "manual", source_key: "", needs_check: "0", printed_utc: nowText, created_utc: nowText };
      T("print_job_extra")[id] = { job_id: id, file_path: "", notes: clean(body.notes || "").slice(0, 2000), took: body.take === false ? "0" : "1", slicer_ids: lines.map(l => String(Math.max(0, Math.min(999, int(l.slicerId))))).join(",") };
      if (sf) for (const n of platesNo) T("print_job_plates")[sf.file_key + "\u001f" + n + "\u001f" + id] = { file_key: sf.file_key, plate: String(n), job_id: id };
      const notes = [];
      const empties = []; // Stage 17: rolls this print emptied (0%): the phone asks "Is this roll empty?"
      lines.forEach((l, i) => {
        const f = l.filament && T("filaments")[l.filament] ? filament(T("filaments")[l.filament]) : null;
        const line = i + 1;
        T("print_job_filament")[id + "\u001f" + line] = { job_id: id, line: String(line), material: f ? f.material : clean(l.material || "PLA"), color_hex: f && isHex(f.hex) ? f.hex.toUpperCase() : isHex(l.hex) ? l.hex.toUpperCase() : "#808080", grams: String(Math.round(Number(l.grams) * 100) / 100), filament_id: f ? f.id : null };
        if (!f || body.take === false) return;
        const took = takeGrams(f, Number(l.grams), l.roll || null);
        took.takes.forEach((t, s) => {
          T("print_job_takes")[id + "\u001f" + line + "\u001f" + (s + 1)] = { job_id: id, line: String(line), seq: String(s + 1), filament_id: f.id, roll_id: t.roll, percent: String(Math.max(1, t.percent)), opened: t.opened ? "1" : "0" };
          T("print_job_take_grams")[id + "\u001f" + line + "\u001f" + (s + 1)] = { job_id: id, line: String(line), seq: String(s + 1), tenths: String(Math.round(t.grams * 10)) };
        });
        for (const t of took.takes) { const r = T("filament_open_rolls")[t.roll]; if (r && int(r.percent_left) === 0 && !empties.some(e => e.roll === r.id)) empties.push({ filament: f.id, roll: r.id, name: f.name + " " + f.material }); }
        notes.push(f.name + " " + f.material + ": took " + gText(took.grams) + (took.short ? " (" + gText(took.short) + " more than your rolls had — check them)" : ""));
      });
      if (body.fromToPrint && T("to_print")[body.fromToPrint] && outcome === "done") {
        delete T("to_print")[body.fromToPrint];
        for (const k of Object.keys(T("to_print_filament"))) if (T("to_print_filament")[k].item_id === body.fromToPrint) delete T("to_print_filament")[k];
      }
      changed("print");
      void store;
      return { job: id, notes, empties };
    }

    // ------------------------------------------------------------------ Stage 15: machines, loaded filament, maintenance
    // Same rules as MakerVault.Core MaintenanceRules: print hours from the log (minutes × copies, × % for failed prints),
    // prints = copies, days = calendar days; due when reached, "soon" within 10%.
    function printHours(j) {
      if (j.source === "live") return int(j.minutes) / 60;
      const share = j.outcome === "done" ? 1 : int(j.percent) / 100;
      return int(j.minutes) * Math.max(1, int(j.copies)) * share / 60;
    }
    const unitLabel = (u, n) => u === "hours" ? "print hours" : u === "prints" ? (Math.abs(n - 1) < 0.001 ? "print" : "prints") : (Math.abs(n - 1) < 0.001 ? "day" : "days");
    const localDay = d => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    const N = v => Math.round(v).toLocaleString();
    function reminderState(t, jobs, nowMs) {
      const last = Date.parse(t.last_done_utc) || 0;
      const mine = jobs.filter(j => j.machine_id === t.machine_id && (Date.parse(j.printed_utc) || 0) > last);
      const every = int(t.every);
      const since = t.unit === "hours" ? mine.reduce((s, j) => s + printHours(j), 0)
        : t.unit === "prints" ? mine.reduce((s, j) => s + Math.max(1, int(j.copies)), 0)
        : Math.max(0, Math.round((localDay(nowMs) - localDay(last)) / 86400000));
      const left = every - since, due = left <= 0, soon = !due && left <= Math.max(1, every * 0.1);
      let dueText;
      if (due) { const over = -left; dueText = Math.round(over) < 1 ? "Due" : t.unit === "hours" ? "Due · " + N(over) + " h over" : "Due · " + N(over) + " " + unitLabel(t.unit, Math.round(over)) + " over"; }
      else dueText = t.unit === "hours" ? "in " + N(Math.ceil(left)) + " h" : "in " + N(Math.ceil(left)) + " " + unitLabel(t.unit, Math.ceil(left));
      return { due, soon, left: Math.round(left * 10) / 10, since: Math.round(since * 10) / 10, dueText };
    }
    function reminders(machineId) {
      const jobs = Object.values(T("print_jobs")), nowMs = Date.now();
      const sups = T("supplies");
      return Object.values(T("maintenance_tasks")).filter(t => !machineId || t.machine_id === machineId).map(t => {
        const st = reminderState(t, jobs, nowMs);
        const sup = t.supply_id && sups[t.supply_id] ? supply(sups[t.supply_id]) : null;
        return { id: t.id, machine: t.machine_id, name: t.name, every: int(t.every), unit: t.unit, everyText: "every " + int(t.every).toLocaleString() + " " + unitLabel(t.unit, int(t.every)),
          due: st.due, soon: st.soon, dueText: st.dueText, left: st.left, order: st.left / Math.max(1, int(t.every)), supply: sup ? sup.name : "", supplyCount: int(t.supply_count) || 1 };
      }).sort((a, b) => a.order - b.order);
    }
    function machineOut(m) {
      const fil = T("filaments");
      const slots = Object.values(T("machine_slots")).filter(x => x.machine_id === m.id).sort((a, b) => int(a.slot) - int(b.slot)).map(x => {
        const f = x.filament_id && fil[x.filament_id] ? filament(fil[x.filament_id]) : null;
        const conf = confirmed(m.id, int(x.slot), x.filament_id || null);
        const sticker = Object.values(T("slot_tags")).find(t => t.machine_id === m.id && int(t.slot) === int(x.slot));
        return { slot: int(x.slot), label: x.label, filament: f ? { id: f.id, name: f.name, material: f.material, hex: f.hex, open: f.open.length, unopened: f.unopened, grams: f.open.length ? f.open[0].grams : null } : null,
          set: conf ? { how: conf.how, utc: conf.confirmed_utc } : null, sticker: sticker ? sticker.code : null };
      });
      const rem = reminders(m.id);
      const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
      const jobs = Object.values(T("print_jobs")).filter(j => j.machine_id === m.id);
      const month = jobs.filter(j => (Date.parse(j.printed_utc) || 0) >= monthStart.getTime());
      return { id: m.id, name: m.name, kind: m.kind, details: m.details || "", live: m.live_kind === "moonraker" && !!m.live_address, address: m.live_address || "", slots, reminders: rem,
        due: rem.filter(r => r.due).length, soon: rem.filter(r => r.soon).length,
        month: { prints: month.reduce((n, j) => n + Math.max(1, int(j.copies)), 0), hours: Math.round(month.reduce((h, j) => h + printHours(j), 0) * 10) / 10 } };
    }
    const machineList = () => Object.values(T("machines")).sort((x, y) => int(x.position) - int(y.position) || x.name.localeCompare(y.name)).map(machineOut);
    function setSlot(machineId, slotNo, body) {
      const m = T("machines")[machineId];
      if (!m) fail(404, "That machine is not in your workshop any more.");
      const key = machineId + "\u001f" + slotNo;
      const row = T("machine_slots")[key] || Object.values(T("machine_slots")).find(x => x.machine_id === machineId && int(x.slot) === slotNo);
      if (!row) fail(404, "That slot is gone. Check the machine on the laptop.");
      const fid = body.filament || null;
      if (fid && !T("filaments")[fid]) fail(404, "That filament is not in your list any more.");
      let opened = false;
      if (fid && body.open) {
        // "An unopened roll? Mark it opened": a filament with no open roll but unopened ones gets one opened (like Open a new roll).
        const f = T("filaments")[fid];
        const rolls = Object.values(T("filament_open_rolls")).filter(r => r.filament_id === fid);
        if (rolls.length === 0 && int(f.unopened) > 0) {
          f.unopened = String(int(f.unopened) - 1);
          f.updated_utc = now();
          const rid = E.newId();
          T("filament_open_rolls")[rid] = { id: rid, filament_id: fid, position: "0", percent_left: "100" };
          opened = true;
          reconcileTags(fid);
        }
      }
      const before = { filament: row.filament_id || null, confirmed: T("slot_confirmed")[slotKey(machineId, slotNo)] ? Object.assign({}, T("slot_confirmed")[slotKey(machineId, slotNo)]) : null };
      const how = body.how === "tag" || body.how === "hand" ? body.how : null;
      if ((row.filament_id || null) === fid && !opened) {
        if (how) { confirm(machineId, slotNo, fid, how); changed("machines"); }
        return { machine: machineOut(m), opened, changed: false, before };
      }
      row.filament_id = fid;
      if (how) confirm(machineId, slotNo, fid, how);
      changed("machines");
      return { machine: machineOut(m), opened, changed: true, before };
    }
    // Stage 23: how each slot was last set. It counts only while the slot still holds that filament.
    const slotKey = (m, n) => m + "\u001f" + n;
    function confirmed(machineId, slotNo, fid) {
      const c = T("slot_confirmed")[slotKey(machineId, slotNo)] || Object.values(T("slot_confirmed")).find(x => x.machine_id === machineId && int(x.slot) === slotNo);
      return c && (c.filament_id || null) === (fid || null) ? c : null;
    }
    function confirm(machineId, slotNo, fid, how) {
      for (const [k, x] of Object.entries(T("slot_confirmed"))) if (x.machine_id === machineId && int(x.slot) === slotNo && k !== slotKey(machineId, slotNo)) delete T("slot_confirmed")[k];
      T("slot_confirmed")[slotKey(machineId, slotNo)] = { machine_id: machineId, slot: String(slotNo), filament_id: fid || null, how, confirmed_utc: now() };
    }
    function undoSlot(machineId, slotNo, before) {
      const m = T("machines")[machineId];
      const row = m && Object.values(T("machine_slots")).find(x => x.machine_id === machineId && int(x.slot) === slotNo);
      if (!row) fail(404, "That slot is gone. Check the machine on the laptop.");
      const fid = before && before.filament && T("filaments")[before.filament] ? before.filament : null;
      row.filament_id = fid;
      for (const [k, x] of Object.entries(T("slot_confirmed"))) if (x.machine_id === machineId && int(x.slot) === slotNo) delete T("slot_confirmed")[k];
      const c = before && before.confirmed;
      if (c && ["tag", "hand", "printer"].includes(c.how)) T("slot_confirmed")[slotKey(machineId, slotNo)] = { machine_id: machineId, slot: String(slotNo), filament_id: c.filament_id || null, how: c.how, confirmed_utc: c.confirmed_utc || now() };
      changed("machines");
      return { machine: machineOut(m) };
    }
    // Stage 23: a sticker on a slot (one per slot; a code is a slot sticker OR a spool tag / barcode, never both).
    function teachSlotTag(body) {
      const c = cleanCode(body.code);
      if (!c) fail(400, "A tag code must be 1 to 200 characters.");
      const m = T("machines")[body.machine];
      const row = m && Object.values(T("machine_slots")).find(x => x.machine_id === m.id && int(x.slot) === int(body.slot));
      if (!row) fail(404, "That slot is gone. Check the machine on the laptop.");
      unteach(c);
      if (T("roll_tags")[c] && !T("roll_tags")[c].set_id) delete T("roll_tags")[c];
      if (T("roll_tags")[c]) fail(409, "That tag is in a spool tag set. Use another sticker for the slot.");
      for (const [k, t] of Object.entries(T("slot_tags"))) if (t.machine_id === m.id && int(t.slot) === int(body.slot)) delete T("slot_tags")[k];
      T("slot_tags")[c] = { code: c, machine_id: m.id, slot: String(int(body.slot)), created_utc: now() };
      changed("machines");
      return { machine: machineOut(m) };
    }
    function maintenanceDone(taskId, body) {
      const t = T("maintenance_tasks")[taskId];
      if (!t) fail(404, "That reminder is gone.");
      const when = now();
      let text = clean(body && body.note || "").slice(0, 200);
      const notes = [];
      const sup = t.supply_id && T("supplies")[t.supply_id];
      if (sup) {
        const have = int(sup.quantity), use = int(t.supply_count) || 1, name = supply(sup).name;
        sup.quantity = String(Math.max(0, have - use));
        sup.updated_utc = when;
        text = (text ? text + " · " : "") + "used " + use + " × " + sup.name;
        notes.push(have >= use ? "Took " + use + " × " + name + " out of Supplies (" + (have - use) + " left)." : name + ": used " + use + " but only " + have + " were listed. Now 0.");
      }
      t.last_done_utc = when;
      const id = E.newId();
      T("maintenance_done")[id] = { id, task_id: t.id, machine_id: t.machine_id, name: t.name, done_utc: when, note: text };
      changed("machines");
      return { notes, machine: T("machines")[t.machine_id] ? machineOut(T("machines")[t.machine_id]) : null };
    }

    // ------------------------------------------------------------------ Stage 16: sliced 3MF files (read by the computers)
    function slicedList() {
      const logged = {};
      for (const x of Object.values(T("print_job_plates"))) { const k = x.file_key + "\u001f" + int(x.plate); logged[k] = (logged[k] || 0) + 1; }
      const projects = T("projects");
      const machines = machineList();
      return Object.values(T("sliced_files")).map(r => {
        let ps; try { ps = JSON.parse(r.plates || "[]"); } catch (e) { ps = []; }
        if (!Array.isArray(ps)) ps = [];
        const plates = ps.filter(p => p && typeof p === "object" && int(p.n) > 0).slice(0, 64).map(p => ({
          n: int(p.n), name: clean(String(p.name || "")) || "Plate " + int(p.n), seconds: Math.max(0, Number(p.s) || 0), grams: Math.max(0, Number(p.g) || 0),
          filament: (Array.isArray(p.fil) ? p.fil : []).filter(f => f && typeof f === "object").slice(0, 32).map(f => ({ id: int(f.id), material: clean(String(f.m || "")), hex: isHex(f.c) ? f.c.toUpperCase() : "#808080", grams: Math.max(0, Number(f.g) || 0) })),
          logged: logged[r.file_key + "\u001f" + int(p.n)] || 0,
        }));
        const pr = r.project_id && projects[r.project_id];
        const m = machineFor(r.printer, machines);
        return { key: r.file_key, name: r.name, title: titleFrom(r.name), project: pr ? pr.name : "", projectId: pr ? pr.id : null, printer: r.printer || "", nozzle: r.nozzle || "",
          machine: m ? m.id : null, machineName: m ? m.name : "", modified: r.file_modified_utc || r.read_utc || "", plates };
      }).filter(f => f.plates.length).sort((a, b) => (Date.parse(b.modified) || 0) - (Date.parse(a.modified) || 0) || a.name.localeCompare(b.name));
    }

    function projectList() {
      const members = Object.values(T("project_group_members"));
      const groups = Object.values(T("project_groups"));
      const tags = Object.values(T("tags")), ptags = Object.values(T("project_tags")), wf = Object.values(T("workflows")), pwf = Object.values(T("project_workflows"));
      const tagNames = Object.fromEntries(tags.map(t => [t.id, t.name])), wfNames = Object.fromEntries(wf.map(w => [w.id, w.name]));
      const label = s => ({ "Not Produced": "Not made yet", "In Progress": "In progress", Completed: "Done", "Needs Attention": "Needs attention" })[s] || s;
      const list = Object.values(T("projects")).sort((a, b) => (b.favorite === "1") - (a.favorite === "1") || (Date.parse(b.updated_utc) || 0) - (Date.parse(a.updated_utc) || 0));
      return {
        projects: list.map(p => ({
          id: p.id, name: p.name, kind: (pwf.filter(x => x.project_id === p.id).sort((a, b) => int(a.position) - int(b.position)).map(x => wfNames[x.workflow_id])[0]) || "",
          status: label(p.status), notMade: p.status === "Not Produced", favorite: p.favorite === "1", demo: p.is_demo === "1",
          tags: ptags.filter(x => x.project_id === p.id).sort((a, b) => int(a.position) - int(b.position)).map(x => tagNames[x.tag_id]).filter(Boolean).slice(0, 8),
          groups: members.filter(m => m.project_id === p.id).map(m => m.group_id), files: 0, cover: null, words: "",
          notes: p.notes, designer: p.designer, source: p.source, statusRaw: p.status, updated: p.updated_utc,
        })),
        groups: groups.map(g => ({ id: g.id, name: g.name, color: g.color, count: members.filter(m => m.group_id === g.id).length })),
      };
    }

    // ------------------------------------------------------------------ Stage 17: spool tags, tag sets, empty rolls, moves
    const isSerial = c => /^NFC:[0-9a-f]{8}$/i.test(c || "");
    function unteach(c) { delete T("filament_barcodes")[c]; delete T("supply_barcodes")[c]; delete T("slot_tags")[c]; }
    function checkRoll(fid, rid) {
      if (!T("filaments")[fid]) fail(404, "That filament is not in your list any more.");
      if (rid && !(T("filament_open_rolls")[rid] && T("filament_open_rolls")[rid].filament_id === fid)) fail(404, "That roll is not on the list any more.");
    }
    function tagSets(forFilament) {
      const tags = Object.values(T("roll_tags"));
      const fil = T("filaments");
      const sets = Object.values(T("tag_sets")).sort((a, b) => int(a.number) - int(b.number)).map(st => {
        const mine = tags.filter(t => t.set_id === st.id), on = mine.find(t => t.filament_id && fil[t.filament_id]);
        const f = on ? filament(fil[on.filament_id]) : null;
        return Object.assign(setOut(st.id), { codes: mine.map(t => t.code), filament: f ? { id: f.id, name: f.name, material: f.material, hex: f.hex } : null, roll: on && on.roll_id && T("filament_open_rolls")[on.roll_id] ? on.roll_id : null, free: st.retired !== "1" && !f, warning: forFilament ? mismatch(st, T("filaments")[forFilament]) : null });
      });
      const used = new Set(Object.values(T("tag_sets")).map(st => int(st.number)));
      let next = 1; while (used.has(next)) next++;
      return { sets, next };
    }
    function createSet(body) {
      const codes = [...new Set((body.codes || []).map(cleanCode).filter(Boolean))];
      if (codes.length < 1 || codes.length > 2) fail(400, "A tag set has 1 or 2 tags.");
      const number = int(body.number);
      if (number < 1 || number > 99999) fail(400, "Set numbers go from 1 to 99,999.");
      checkRoll(body.filamentId, body.rollId || null);
      if (Object.values(T("tag_sets")).some(st => int(st.number) === number)) fail(409, "Set #" + number + " already exists. Pick another number.");
      for (const c of codes) { const old = T("roll_tags")[c]; if (old && old.set_id && T("tag_sets")[old.set_id]) fail(409, "That tag is already in set #" + T("tag_sets")[old.set_id].number + "."); }
      const f = T("filaments")[body.filamentId], sid = E.newId(), t = now();
      T("tag_sets")[sid] = { id: sid, number: String(number), orig_material: f.material, orig_colour: f.colour, orig_hex: f.color_hex, retired: "0", created_utc: t };
      for (const c of codes) { unteach(c); T("roll_tags")[c] = { code: c, set_id: sid, filament_id: f.id, roll_id: body.rollId || null, kind: "rfid", updated_utc: t }; }
      changed("filament");
      return { set: setOut(sid), filament: filament(f) };
    }
    // Put a set on a roll (re-teach), free it (kept, no roll) or retire it (thrown out).
    function setAction(sid, action, body) {
      const st = T("tag_sets")[sid];
      if (!st) fail(404, "That tag set is gone.");
      const mine = Object.values(T("roll_tags")).filter(t => t.set_id === sid);
      if (action === "put") {
        checkRoll(body.filamentId, body.rollId || null);
        if (!mine.length) fail(400, "This set has no tags yet.");
        st.retired = "0";
        mine.forEach(t => { t.filament_id = body.filamentId; t.roll_id = body.rollId || null; t.updated_utc = now(); });
      } else if (action === "free") mine.forEach(t => { t.filament_id = null; t.roll_id = null; t.updated_utc = now(); });
      else if (action === "retire") { mine.forEach(t => delete T("roll_tags")[t.code]); st.retired = "1"; }
      else fail(404, "Not found.");
      changed("filament");
      return { set: setOut(sid), warning: action === "put" ? mismatch(st, T("filaments")[body.filamentId]) : null };
    }
    // Same rule as the laptop's TagRules.Mismatch: the printer reads the tags' own Bambu material and colour.
    function mismatch(st, f) {
      if (!st || !f) return null;
      const kind = m => { const k = bambuKey(m); return k.endsWith("BASIC") && k.length > 5 ? k.slice(0, -5) : k; };
      const sameMat = kind(st.orig_material) === kind(f.material);
      const sameCol = clean(st.orig_colour).toLowerCase() === clean(f.colour).toLowerCase() || (isHex(st.orig_hex) && isHex(f.color_hex) && colourGap(st.orig_hex, f.color_hex) <= 60);
      return sameMat && sameCol ? null : "Set #" + st.number + " was " + st.orig_material + " · " + st.orig_colour + ". The printer will think this roll is " + st.orig_colour.toLowerCase() + " " + st.orig_material + ".";
    }
    // One tag (an NFC sticker or a single RFID tag) taught to one roll (re-teaching it if it pointed at something else).
    function teachTag(body) {
      const c = cleanCode(body.code);
      if (!c) fail(400, "A tag code must be 1 to 200 characters.");
      checkRoll(body.filamentId, body.rollId || null);
      unteach(c);
      const old = T("roll_tags")[c];
      T("roll_tags")[c] = { code: c, set_id: old ? old.set_id || null : null, filament_id: body.filamentId, roll_id: body.rollId || null, kind: isSerial(c) ? "rfid" : "nfc", updated_utc: now() };
      if (old && old.set_id) for (const t of Object.values(T("roll_tags")).filter(x => x.set_id === old.set_id)) { t.filament_id = body.filamentId; t.roll_id = body.rollId || null; t.updated_utc = now(); }
      changed("filament");
      return { filament: filament(T("filaments")[body.filamentId]) };
    }
    // Note 12: the roll is empty: it comes off the list (the filament stays, so a new roll is one tap away); its sets are
    // kept (free) or retired; single tags on it are let go.
    function emptyRoll(fid, rid, keepTags) {
      const r = T("filament_open_rolls")[rid];
      if (!r || r.filament_id !== fid) fail(404, "That roll is not on the list any more.");
      delete T("filament_open_rolls")[rid];
      dropGrams(rid);
      const kept = [], retired = [];
      for (const t of Object.values(T("roll_tags")).filter(x => x.roll_id === rid)) {
        const st = t.set_id && T("tag_sets")[t.set_id];
        if (!st) { delete T("roll_tags")[t.code]; continue; }
        if (keepTags) { t.filament_id = null; t.roll_id = null; t.updated_utc = now(); if (!kept.includes(int(st.number))) kept.push(int(st.number)); }
        else { delete T("roll_tags")[t.code]; st.retired = "1"; if (!retired.includes(int(st.number))) retired.push(int(st.number)); }
      }
      const row = T("filaments")[fid];
      row.updated_utc = now();
      changed("filament");
      const f = filament(row);
      return { filament: f, keptSets: kept, retiredSets: retired, outOfStock: f.out };
    }
    // Note 8: move a filament to another slot (this machine or another). What was there goes back to storage, swaps into
    // the slot it came from, or (elsewhere) comes back as "displaced" for the next pick.
    function move(body) {
      const slotRow = (m, n) => Object.values(T("machine_slots")).find(x => x.machine_id === m && int(x.slot) === int(n));
      const to = body.to && slotRow(body.to.machine, body.to.slot);
      if (!to) fail(404, "That slot is gone. Check the machines on the laptop.");
      const from = body.from ? slotRow(body.from.machine, body.from.slot) : null;
      if (body.from && !from) fail(404, "That slot is gone. Check the machines on the laptop.");
      const fid = from ? from.filament_id : body.filament;
      if (!fid || !T("filaments")[fid]) fail(400, "There's nothing to move.");
      if (from === to) return { displaced: null };
      const was = to.filament_id || null;
      to.filament_id = fid;
      if (from) from.filament_id = was && body.displaced === "swap" ? was : null;
      confirm(to.machine_id, int(to.slot), fid, "hand"); // Stage 23: a move is your word
      if (from) confirm(from.machine_id, int(from.slot), from.filament_id || null, "hand");
      changed("machines");
      return { displaced: was && body.displaced === "elsewhere" ? (() => { const f = filament(T("filaments")[was]); return { id: f.id, name: f.name, material: f.material, hex: f.hex }; })() : null };
    }

    // ------------------------------------------------------------------ the routes (same as the laptop's /api)
    return async function api(path, body) {
      const [route, query] = path.split("?");
      const q = Object.fromEntries(new URLSearchParams(query || ""));
      const s = route.replace(/^\/api\/?/, "").split("/").filter(Boolean);
      const post = body !== undefined;
      const a = s[0] || "";
      if (a === "hello") return info();
      if (a === "projects" && !post) {
        const all = projectList();
        if (s.length === 1) return all;
        const p = all.projects.find(x => x.id === s[1]);
        if (!p) fail(404, "That project is not in the library any more.");
        return { id: p.id, name: p.name, kinds: p.kind ? [p.kind] : [], status: p.status, favorite: p.favorite, tags: p.tags, notes: p.notes || "", designer: p.designer || "", source: p.source || "",
          groups: all.groups.filter(g => p.groups.includes(g.id)).map(g => g.name), cover: null, files: [], phoneNoFiles: true };
      }
      if (a === "choices") {
        const all = filaments();
        const merge = (mine, common) => { const seen = new Set(); const out = []; for (const x of mine.filter(Boolean).concat(common)) { const k = x.trim().toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x.trim()); } } return out; };
        const sortCI = arr => [...new Set(arr)].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" }));
        return {
          materials: merge(sortCI(all.map(f => f.material)), COMMON_MATERIALS), brands: merge(sortCI(all.map(f => f.brand)), COMMON_BRANDS),
          colours: merge(sortCI(all.map(f => f.colour)), COLOUR_NAMES).map(name => ({ name, hex: (all.find(f => f.colour.toLowerCase() === name.toLowerCase()) || {}).hex || colourFor(name) })),
          diameters: ["1.75", "2.85"],
        };
      }
      if (a === "lookup") return lookup(q.code || "");
      if (a === "barcode" && post && s.length === 1) {
        setBarcode(body.code, body.filamentId);
        const row = T("filaments")[body.filamentId];
        if (body.addUnopened && int(row.unopened) < MAX_UNOPENED) { row.unopened = String(int(row.unopened) + 1); row.updated_utc = now(); changed("filament"); }
        return { filament: filament(row) };
      }
      if (a === "barcode" && s[1] === "forget" && post) { const c = cleanCode(body.code); if (c && T("filament_barcodes")[c]) { delete T("filament_barcodes")[c]; changed("filament"); } return { done: true }; }
      if (a === "supplies" && !post) { const items = supplies(); return { drawers: drawers().map(d => ({ id: d.id, name: d.name, note: d.note || "", count: items.filter(i => i.drawer === d.id).length })), items, low: items.filter(i => i.low || i.out).length }; }
      if (a === "supply-barcode" && post && s.length === 1) {
        setSupplyBarcode(body.code, body.supplyId);
        const x = T("supplies")[body.supplyId];
        if (body.addOne) { x.quantity = String(Math.min(1000000, int(x.quantity) + 1)); x.updated_utc = now(); changed("supplies"); }
        return { supply: supply(x) };
      }
      if (a === "supply-barcode" && s[1] === "forget" && post) { const c = cleanCode(body.code); if (c && T("supply_barcodes")[c]) { delete T("supply_barcodes")[c]; changed("supplies"); } return { done: true }; }
      if (a === "supply" && s.length === 1 && post) {
        if (body.barcode) { const c = cleanCode(body.barcode); if (!c) fail(400, "A barcode must be 1 to 200 characters."); const own = ownLabel(c); if (own) fail(400, own); }
        const id = saveSupply(body, null);
        if (body.barcode) setSupplyBarcode(body.barcode, id);
        return { supply: supply(T("supplies")[id]) };
      }
      if (a === "supply" && s.length === 2 && !post) {
        const x = T("supplies")[s[1]];
        if (!x) fail(404, "That item is not in your supplies any more.");
        return { supply: supply(x), barcodes: supplyBarcodes(x.id), drawers: drawers().map(d => ({ id: d.id, name: d.name })), categories: SUPPLY_CATEGORIES };
      }
      if (a === "supply" && s.length === 3 && s[2] === "delete" && post) {
        // Same as the laptop's Delete item: its barcodes, maker/model and project uses go too; maintenance keeps the task.
        const x = T("supplies")[s[1]];
        if (!x) fail(404, "That item is not in your supplies any more.");
        for (const [k, u] of Object.entries(T("supply_uses"))) if (u.supply_id === x.id) delete T("supply_uses")[k];
        for (const [k, b] of Object.entries(T("supply_barcodes"))) if (b.supply_id === x.id) delete T("supply_barcodes")[k];
        delete T("supply_makers")[x.id];
        for (const m of Object.values(T("maintenance_tasks"))) if (m.supply_id === x.id) m.supply_id = null;
        delete T("supplies")[x.id];
        changed("supplies");
        return { done: true, drawer: x.drawer_id || null };
      }
      if (a === "supply" && s.length === 2 && post) { const id = saveSupply(body, s[1]); return { supply: supply(T("supplies")[id]) }; }
      if (a === "supply-choices" && !post) {
        const cats = [...new Set(Object.values(T("supplies")).map(x => x.category).filter(Boolean).concat(SUPPLY_CATEGORIES))];
        const makers = [...new Set(Object.values(T("supply_makers")).map(m => m.maker).filter(Boolean).concat(["Bambu Lab", "Snapmaker", "Prusa", "Creality", "E3D"]))];
        const models = [...new Set(Object.values(T("supply_makers")).map(m => m.model).filter(Boolean))];
        return { drawers: drawers().map(d => ({ id: d.id, name: d.name })), categories: cats, makers, models };
      }
      if (a === "toprint" && !post) return toPrint();
      if (a === "sliced" && !post) { const files = slicedList(); return s.length === 2 ? { file: files.find(f => f.key === s[1]) || fail(404, "That sliced file isn't in the library any more.") } : { files }; }
      if (a === "machines" && !post) { const list = machineList(); return { machines: list, due: list.reduce((n, m) => n + m.due, 0) }; }
      // Stage 15: one machine, change what's loaded in a slot, tick off a reminder.
      if (a === "machine" && s.length === 2 && !post) { const m = T("machines")[s[1]]; if (!m) fail(404, "That machine is not in your workshop any more."); return { machine: machineOut(m) }; }
      if (a === "machine" && s.length === 3 && s[2] === "slot" && post) return setSlot(s[1], int(body.slot), body);
      if (a === "machine" && s.length === 3 && s[2] === "slot-undo" && post) return undoSlot(s[1], int(body.slot), body.before);
      if (a === "slot-tag" && s.length === 1 && post) return teachSlotTag(body);
      if (a === "slot-tag" && s[1] === "forget" && post) { const c = cleanCode(body.code); if (c && T("slot_tags")[c]) { delete T("slot_tags")[c]; changed("machines"); } return { done: true }; }
      if (a === "maintenance" && s.length === 3 && s[2] === "done" && post) return maintenanceDone(s[1], body);
      if (a === "supply" && s[2] === "quantity" && post) {
        const delta = int(body.delta);
        if (delta === 0 || delta < -1000 || delta > 1000) fail(400, "Change a few at a time.");
        const x = T("supplies")[s[1]];
        if (!x) fail(404, "That item is not in your supplies any more.");
        x.quantity = String(Math.max(0, Math.min(1000000, int(x.quantity) + delta)));
        x.updated_utc = now();
        changed("supplies");
        return { supply: supply(x) };
      }
      if (a === "log" && post) return logPrint(body);
      // ---------------------------------------------------------------- Stage 17
      if (a === "favourites" && !post) return { ids: Object.keys(T("filament_favourites")) };
      if (a === "bambu-colours" && !post) return { colours: q.code ? [bambuByCode(q.code)].filter(Boolean) : q.material != null ? bambuFor(q.material) : BAMBU() };
      if (a === "tags" && !post) return tagSets(q.filament || null);
      if (a === "tag-set" && s.length === 1 && post) return createSet(body);
      if (a === "tag-set" && s.length === 3 && post) return setAction(s[1], s[2], body);
      if (a === "tag" && s.length === 1 && post) return teachTag(body);
      if (a === "tag" && s[1] === "forget" && post) { const c = cleanCode(body.code); const t = c && T("roll_tags")[c]; if (t && !t.set_id) { delete T("roll_tags")[c]; changed("filament"); } return { done: true }; }
      if (a === "move" && post) return move(body);
      if (a === "filament") {
        if (s.length === 1 && !post) {
          const all = filaments();
          return { filaments: all, counts: { rolls: all.reduce((n, f) => n + f.total, 0), unopened: all.reduce((n, f) => n + f.unopened, 0), open: all.reduce((n, f) => n + f.open.length, 0), low: all.filter(f => f.low).length, confirm: all.filter(f => f.confirm).length } };
        }
        if (s.length === 1 && post) {
          const material = clean(body.material), brand = clean(body.brand), colour = clean(body.colour), d = body.diameter === "2.85" ? "2.85" : "1.75";
          if (!material || !colour) fail(400, "Pick a material and a colour.");
          const unopened = body.unopened == null ? 1 : int(body.unopened);
          if (unopened < 0 || unopened > MAX_UNOPENED) fail(400, "Check the number of rolls.");
          const key = nameKey(material, brand, colour, d);
          const existing = Object.values(T("filaments")).find(f => f.name_key === key);
          if (existing) fail(409, "You already have this filament.", { error: "You already have this filament.", existing: filament(existing) });
          const id = E.newId(), t = now();
          T("filaments")[id] = { id, material, brand, colour, color_hex: isHex(body.hex) ? body.hex.toUpperCase() : colourFor(colour, material, brand), diameter_mm: d, notes: "", unopened: String(unopened), name_key: key, created_utc: t, updated_utc: t };
          if (body.openPercent != null) { const rid = E.newId(); T("filament_open_rolls")[rid] = { id: rid, filament_id: id, position: "0", percent_left: String(Math.max(0, Math.min(100, int(body.openPercent)))) }; }
          // Stage 19: the open roll's amount in grams (a new filament's full roll is 1 kg until it's changed on a computer).
          else if (body.openGrams != null) { const g = Number(body.openGrams); if (!isFinite(g) || g < 0 || g > MAX_GRAMS) fail(400, "Type the grams left, 0 to 20,000."); const rid = E.newId(); const r = T("filament_open_rolls")[rid] = { id: rid, filament_id: id, position: "0", percent_left: "100" }; setGrams(r, g, DEFAULT_ROLL_GRAMS); }
          if (body.barcode) setBarcode(body.barcode, id);
          changed("filament");
          return { filament: filament(T("filaments")[id]) };
        }
        const id = s[1];
        if (s.length === 2 && !post) {
          const row = T("filaments")[id];
          if (!row) fail(404, "That filament is not in your list any more.");
          return { filament: filament(row), barcodes: Object.values(T("filament_barcodes")).filter(b => b.filament_id === id).map(b => b.code) };
        }
        if (s[2] === "label") fail(400, "Print QR labels on the computer (Filament › Labels). The phone reads them.");
        if (post && s[2] === "unopened") {
          const delta = int(body.delta);
          if (delta < -100 || delta > 100) fail(400, "Change one roll at a time.");
          return changeFilament(id, row => { const next = Math.max(0, Math.min(MAX_UNOPENED, int(row.unopened) + delta)); if (next === int(row.unopened)) return false; row.unopened = String(next); });
        }
        if (post && s[2] === "open-new") {
          return changeFilament(id, row => {
            const rolls = Object.values(T("filament_open_rolls")).filter(r => r.filament_id === id);
            if (rolls.length >= MAX_OPEN) fail(400, "Up to 999 open rolls per filament.");
            row.unopened = String(Math.max(0, int(row.unopened) - 1));
            const rid = E.newId();
            T("filament_open_rolls")[rid] = { id: rid, filament_id: id, position: String(rolls.reduce((m, r) => Math.max(m, int(r.position)), -1) + 1), percent_left: "100" };
            // Stage 17: opened by tapping its tag ("open this roll"): that tag (and its set) is on the new roll now.
            const tag = body.tag && T("roll_tags")[body.tag];
            if (tag && tag.filament_id === id) for (const t of Object.values(T("roll_tags")).filter(x => x === tag || (tag.set_id && x.set_id === tag.set_id))) { t.roll_id = rid; t.updated_utc = now(); }
            reconcileTags(id);
          });
        }
        if (post && s[2] === "notes") {
          const notes = body.notes || "";
          if (notes.length > MAX_NOTES) fail(400, "Notes can be up to 2000 characters.");
          return changeFilament(id, row => { if (row.notes === notes) return false; row.notes = notes; });
        }
        if (post && s[2] === "favourite") {
          const on = !!body.on, favs = T("filament_favourites");
          if (!T("filaments")[id]) fail(404, "That filament is not in your list any more.");
          if (on && !favs[id] && Object.keys(favs).length >= 30) fail(400, "Up to 30 favourites. Un-star one first.");
          if (on && !favs[id]) favs[id] = { filament_id: id, starred_utc: now() };
          if (!on) delete favs[id];
          changed("filament");
          return { filament: filament(T("filaments")[id]) };
        }
        if (post && s[2] === "colour") {
          // Stage 17 note 1: set the colour (name and swatch) on the phone too.
          const row = T("filaments")[id];
          if (!row) fail(404, "That filament is not in your list any more.");
          const colour = clean(body.colour);
          if (!colour) fail(400, "Give the colour a name.");
          if (colour.length > 80) fail(400, "That colour name is too long.");
          const hexv = isHex(body.hex) ? body.hex.toUpperCase() : colourFor(colour, row.material, row.brand);
          const key = nameKey(row.material, row.brand, colour, row.diameter_mm);
          const twin = Object.values(T("filaments")).find(f => f.id !== id && f.name_key === key);
          if (twin) fail(409, "You already have " + (twin.brand ? twin.brand + " " : "") + twin.colour + " " + twin.material + ". Change that one instead.");
          return changeFilament(id, r => { if (r.colour === colour && r.color_hex === hexv) return false; r.colour = colour; r.color_hex = hexv; r.name_key = key; });
        }
        if (post && s[2] === "roll" && s[3] && s[4] === "empty") return emptyRoll(id, s[3], body.keepTags !== false);
        if (post && s[2] === "roll" && s[3]) {
          const r = T("filament_open_rolls")[s[3]];
          if (s[4] === "used-up") return changeFilament(id, () => { if (!r || r.filament_id !== id) return false; delete T("filament_open_rolls")[s[3]]; dropGrams(s[3]); });
          // Stage 19: amounts in grams: { grams } sets it, { deltaGrams } adds or takes some, { scale, spool } is "Weigh it"
          // (scale reading − empty spool; the spool weight is remembered for this filament). { percent }/{ delta } still work.
          if (body.grams != null || body.deltaGrams != null || body.scale != null) return changeFilament(id, () => {
            if (!r || r.filament_id !== id) return false;
            const full = rollGrams(id);
            let g;
            if (body.scale != null) {
              const scale = Number(body.scale), spool = Number(body.spool);
              if (!isFinite(scale) || scale < 0 || scale > 30000) fail(400, "Type what the scale says, in grams.");
              if (!isFinite(spool) || spool < 1 || spool > 5000) fail(400, "Type what an empty spool weighs (1 to 5,000 g).");
              const sp = Math.round(spool);
              const had = T("filament_spool_grams")[id];
              if (!had || int(had.grams) !== sp) T("filament_spool_grams")[id] = { filament_id: id, grams: String(sp) };
              g = Math.max(0, scale - sp);
            } else if (body.grams != null) {
              g = Number(body.grams);
              if (!isFinite(g) || g < 0 || g > MAX_GRAMS) fail(400, "Type the grams left, 0 to 20,000.");
            } else {
              const now0 = gramsLeft(r, full);
              if (now0 === null) fail(400, "Type how much is left first.");
              g = Math.max(0, Math.min(MAX_GRAMS, now0 + Number(body.deltaGrams)));
            }
            g = Math.round(g * 10) / 10;
            if (gramsLeft(r, full) === g && T("filament_roll_left")[r.id]) return false;
            setGrams(r, g, full);
          });
          return changeFilament(id, () => {
            if (!r || r.filament_id !== id) return false;
            let value = body.percent;
            if (value != null && (value < 0 || value > 100)) fail(400, "Type a number from 0 to 100.");
            if (value == null) {
              if (body.delta == null) fail(400, "Nothing to change.");
              if (int(r.percent_left) < 0) fail(400, "Type how much is left first.");
              value = Math.max(0, Math.min(100, int(r.percent_left) + int(body.delta)));
            }
            if (int(r.percent_left) === value) return false;
            r.percent_left = String(Math.round(value));
            dropGrams(r.id);
          });
        }
      }
      fail(404, "Not found.");
    };
  }

  root.MVStore = { createApi, ApiError, guessColour, colourFor, bambuFind, bambuByCode, bambuFor, brandFor, brandLines, brandLineFor, brandForLine, brandSearch, brandFind, nameKey, matchSliced, machineFor, titleFrom };
})(typeof self !== "undefined" ? self : globalThis);
