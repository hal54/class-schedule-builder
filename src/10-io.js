/* =====================================================================
   IO: read the Registrar proof, write Additions + annotated proof
===================================================================== */
const cellText = (v) => {
  if (v == null) return "";
  if (typeof v === "object" && !(v instanceof Date)) {
    if (v.richText) return v.richText.map((t) => t.text).join("");
    if (v.text != null) return String(v.text);
    if (v.result != null) return String(v.result);
  }
  return String(v).trim();
};
const HEAD_KEYS = {
  status: ["status"], combined: ["combined"], course: ["course"], room: ["room"],
  start: ["mtgstart", "start"], end: ["mtgend", "end"], days: ["days"], mode: ["mode"],
  attr: ["crseattr", "attr", "attribute"], session: ["session", "sess"], name: ["name", "instructor"], comments: ["comments", "comment"],
};
function findHeader(ws) {
  for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
    const map = {};
    ws.getRow(r).eachCell((c, n) => {
      const t = cellText(c.value).toLowerCase().replace(/[^a-z]/g, "");
      for (const [k, alts] of Object.entries(HEAD_KEYS)) if (alts.includes(t) && !(k in map)) map[k] = n;
    });
    if (map.course && (map.days || map.start)) return { row: r, map };
  }
  return null;
}
function rowFromCells(get, srcRow) {
  const course = cellText(get("course"));
  const m = /^\s*([A-Za-z]{2,4}\s*\d{3}[A-Za-z]?)\s*-\s*(\w+)\s*$/.exec(course);
  if (!m) return null;
  const st = String(cellText(get("status")) || "A").toUpperCase().slice(0, 1);
  const r = blankRow({
    src: srcRow, isNew: false,
    status: "ACS".includes(st) ? st : "A",
    combined: cellText(get("combined")),
    courseCode: normCourse(m[1]), section: m[2],
    room: normRoom(cellText(get("room"))),
    days: parseDays(cellText(get("days"))).days,
    start: readTime(get("start")), end: readTime(get("end")),
    mode: normMode(cellText(get("mode"))),
    session: normSession(cellText(get("session"))),
    attr: normAttr(cellText(get("attr"))),
    name: cellText(get("name")),
    origComments: cellText(get("comments")),
  });
  r.orig = snapshot(r);
  return r;
}
/* Reads a proof: the Registrar's original, or an annotated proof this app exported.
   For an exported one, the saved changes are restored and the workbook is put back to its
   original state, so the next export starts from the Registrar's values again. */
async function readProof(buf, wbLoaded) {
  const wb = wbLoaded || new ExcelJS.Workbook();
  if (!wbLoaded) await wb.xlsx.load(buf.slice(0));
  const ws = wb.worksheets[0];
  const h = findHeader(ws);
  if (!h) throw new Error("Could not find the Status / Course / Days columns in the first sheet.");
  const rows = [];
  for (let n = h.row + 1; n <= ws.rowCount; n++) {
    const row = ws.getRow(n);
    const r = rowFromCells((k) => (h.map[k] ? row.getCell(h.map[k]).value : null), n);
    if (r) rows.push(r);
  }
  const data = readData(wb);
  const hasLog = !!wb.getWorksheet(LOG_SHEET);
  let resumed = 0, how = "";
  if (data && data.kind === "proof") {
    const bySrc = new Map(rows.map((r) => [r.src, r]));
    (data.rows || []).forEach((d) => {
      const r = bySrc.get(d.src);
      if (!r) return;
      r.orig = { ...snapshot(r), ...d.orig };
      r.origComments = d.origComments || "";
      r.note = d.note || "";
      r.release = d.release || "";
      if (!findHeaderCol(h, "session")) r.session = d.session || "REG";
      if (!r.orig.session) r.orig.session = "REG";
      resumed++;
    });
    restoreCells(ws, data.cells || []);
    how = "data";
  } else if (hasLog) {
    resumed = restoreFromLog(wb.getWorksheet(LOG_SHEET), rows, ws, h);
    how = "log";
  }
  let outBuf = buf;
  if (data || hasLog) {
    [LOG_SHEET, DATA_SHEET].forEach((n) => { const w = wb.getWorksheet(n); if (w) wb.removeWorksheet(w.id); });
    outBuf = toBuffer(await wb.xlsx.writeBuffer());
  }
  return { kind: "proof", rows, sheetName: ws.name, buf: outBuf, resumed, how, meta: data ? data.meta : null };
}
const findHeaderCol = (h, k) => h.map[k];
/* CSV fallback (same headers) */
function parseCsv(text) {
  const out = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
function readCsv(text) {
  const t = parseCsv(text);
  const hi = t.findIndex((r) => r.some((c) => /course/i.test(c)));
  if (hi < 0) throw new Error("CSV needs a header row with a Course column.");
  const map = {};
  t[hi].forEach((c, i) => {
    const k = c.toLowerCase().replace(/[^a-z]/g, "");
    for (const [key, alts] of Object.entries(HEAD_KEYS)) if (alts.includes(k) && !(key in map)) map[key] = i;
  });
  const rows = [];
  t.slice(hi + 1).forEach((cells, i) => {
    const r = rowFromCells((k) => (map[k] != null ? cells[map[k]] : null), hi + 2 + i);
    if (r) rows.push(r);
  });
  return { rows, sheetName: "CSV" };
}

const dayTimeText = (r) => {
  if (!hasMeeting(r)) return r.mode === "OA" ? "Online asynchronous" : "";
  return `${r.days} ${fmt12(r.start)} - ${fmt12(r.end)}`;
};
const toBuffer = (b) => (b instanceof ArrayBuffer ? b : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

/* "Special Section Description": attributes, then anything non-standard about mode or session. */
function specialDesc(r) {
  const parts = [r.attr];
  if (isHybrid(r.mode)) parts.push(modeLabel(r.mode));
  if ((r.session || "REG") !== "REG") parts.push(sessionLabel(r.session));
  return parts.filter(Boolean).join("; ");
}

async function buildAdditions(tplBuf, rows, term, dept, tbd, meta) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(tplBuf.slice(0));
  const ws = wb.worksheets[0];
  ws.getCell("B3").value = term || "";
  ws.getCell("I3").value = dept || "";
  const list = rows.filter((r) => r.isNew && r.status !== "C");
  const START = 5;
  const tplLast = 51;
  const styleRow = ws.getRow(START + 1);
  list.forEach((r, i) => {
    const n = START + i;
    if (n > tplLast) {
      for (let c = 1; c <= 9; c++) {
        const src = styleRow.getCell(c), dst = ws.getRow(n).getCell(c);
        dst.style = JSON.parse(JSON.stringify(src.style || {}));
      }
    }
    const T = (v) => (tbd && !String(v || "").trim() ? "TBD" : v);
    const vals = [r.status === "S" ? "S" : "", r.courseCode, r.section, T(r.name), String(r.cr || ""), String(r.hr || ""), r.mode === "OA" ? dayTimeText(r) : T(dayTimeText(r)), T(r.room), specialDesc(r)];
    vals.forEach((v, c) => { ws.getRow(n).getCell(c + 1).value = v; });
  });
  writeData(wb, {
    v: 1, kind: "additions", meta,
    rows: list.map((r) => ({ courseCode: r.courseCode, section: r.section, status: r.status, mode: r.mode, session: r.session || "REG", release: r.release || "", combined: r.combined || "", note: r.note || "", name: r.name, room: r.room, days: r.days, start: r.start, end: r.end, attr: r.attr, cr: r.cr, hr: r.hr })),
  });
  return toBuffer(await wb.xlsx.writeBuffer());
}

const YELLOW = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2B3" } };
const GREEN = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9F2DC" } };
const RED = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6D3D0" } };

/* Cells loaded from a file can share one style object, so give this cell its own copy. */
function paint(c, fill, isTime) {
  const st = JSON.parse(JSON.stringify(c.style || {}));
  st.fill = JSON.parse(JSON.stringify(fill));
  if (isTime) st.numFmt = TIME_FMT;
  c.style = st;
}

async function buildAnnotated(origBuf, rows, autoOn, term, tbd, meta) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(origBuf.slice(0));
  [LOG_SHEET, DATA_SHEET].forEach((n) => { const w = wb.getWorksheet(n); if (w) wb.removeWorksheet(w.id); });
  const ws = wb.worksheets[0];
  const h = findHeader(ws);
  const col = (k) => h.map[k];
  /* Every cell this export changes is recorded first, so importing the file later can put it back. */
  const cells = [], seen = new Set();
  const record = (c) => {
    if (seen.has(c.address)) return;
    seen.add(c.address);
    const st = c.style || {};
    cells.push({ r: +c.row, c: +c.col, v: serial(c.value), fill: st.fill ? JSON.parse(JSON.stringify(st.fill)) : null, numFmt: st.numFmt || null });
  };
  let commentsCol = col("comments");
  if (!commentsCol) {
    commentsCol = ws.getRow(h.row).cellCount + 1;
    record(ws.getRow(h.row).getCell(commentsCol));
    ws.getRow(h.row).getCell(commentsCol).value = "Comments";
  }
  let changed = 0;
  for (const r of rows) {
    if (!r.src) continue;
    const row = ws.getRow(r.src);
    const ch = changedFields(r);
    const fill = r.status === "C" && r.orig.status !== "C" ? RED : YELLOW;
    const put = (k, v, isTime) => {
      if (!col(k)) return;
      const c = row.getCell(col(k));
      record(c);
      c.value = v;
      paint(c, fill, isTime);
    };
    ch.forEach((k) => {
      if (k === "start" || k === "end") put(k, r[k] == null ? null : r[k] / 1440, true);
      else if (k === "status") put("status", r.status);
      else if (k === "session") put("session", sessionLabel(r.session));
      else put(k, r[k] === "" ? (tbd && (k === "name" || k === "room") ? "TBD" : null) : r[k]);
    });
    const cm = exportComment(r, autoOn);
    if (cm !== r.origComments) {
      const c = row.getCell(commentsCol);
      record(c);
      c.value = cm || null;
      if (ch.length) paint(c, fill);
    }
    if (ch.length) changed++;
  }
  /* Change Log sheet: every change and every addition, for the Registrar's reference. */
  const log = wb.addWorksheet("Change Log");
  log.addRow(["Kind", "Course", "Section", "Field", "Was", "Now", "Comment"]).font = { bold: true };
  rows.forEach((r) => {
    if (r.isNew) {
      if (r.status !== "C") log.addRow(["Added", r.courseCode, r.section, "", "", whenOf(r) + (r.room ? " · " + r.room : ""), exportComment(r, false)]);
    } else {
      diffList(r).forEach((d) => log.addRow([r.status === "C" ? "Cancelled" : "Changed", r.courseCode, r.section, d.label, d.was, d.now, exportComment(r, autoOn)]));
    }
  });
  [10, 12, 10, 12, 22, 34, 50].forEach((w, i) => (log.getColumn(i + 1).width = w));
  writeData(wb, {
    v: 1, kind: "proof", meta, cells,
    rows: rows.filter((r) => r.src && (isChanged(r) || r.note || r.release)).map((r) => ({ src: r.src, orig: r.orig, origComments: r.origComments || "", note: r.note || "", release: r.release || "", session: r.session || "REG" })),
  });
  return { buf: toBuffer(await wb.xlsx.writeBuffer()), changed };
}


/* =====================================================================
   Resume support: a hidden sheet in each export holds what the visible
   cells cannot (original values, notes, release waves, mode and session
   details, settings), so the two exported files can be imported later.
===================================================================== */
const DATA_SHEET = "Schedule Builder data";
const LOG_SHEET = "Change Log";
const MARKS = ["FFFFF2B3", "FFF6D3D0"];
const serial = (v) => (v instanceof Date ? { d: v.toISOString() } : v == null ? null : JSON.parse(JSON.stringify(v)));
const unserial = (v) => (v && typeof v === "object" && v.d && Object.keys(v).length === 1 ? new Date(v.d) : v);
const b64utf8 = (s) => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); };
const unb64utf8 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); };

function writeData(wb, obj) {
  const old = wb.getWorksheet(DATA_SHEET);
  if (old) wb.removeWorksheet(old.id);
  const ws = wb.addWorksheet(DATA_SHEET, { state: "hidden" });
  ws.getCell("A1").value = "Saved by Schedule Builder so this file can be imported again to continue working. Safe to ignore; please do not edit.";
  const s = b64utf8(JSON.stringify(obj));
  for (let i = 0, n = 2; i < s.length; i += 30000, n++) ws.getCell("A" + n).value = s.slice(i, i + 30000);
}
function readData(wb) {
  const ws = wb.getWorksheet(DATA_SHEET);
  if (!ws) return null;
  let s = "";
  for (let n = 2; n <= ws.rowCount; n++) { const v = ws.getRow(n).getCell(1).value; if (typeof v === "string") s += v; }
  try { return JSON.parse(unb64utf8(s.replace(/\s+/g, ""))); } catch (e) { return null; }
}
const isMarked = (c) => { const f = c.fill; return !!(f && f.fgColor && MARKS.includes(String(f.fgColor.argb || "").toUpperCase())); };
function setStyle(c, fill, numFmt) {
  const st = JSON.parse(JSON.stringify(c.style || {}));
  if (fill) st.fill = fill; else delete st.fill;
  if (numFmt) st.numFmt = numFmt;
  c.style = st;
}
function restoreCells(ws, cells) {
  cells.forEach((x) => {
    const c = ws.getRow(x.r).getCell(x.c);
    c.value = unserial(x.v);
    setStyle(c, x.fill, x.numFmt);
  });
}

/* Older exports have no hidden sheet: rebuild the original values from the Change Log instead. */
const LABEL_KEY = Object.fromEntries(Object.entries(FIELD_LABEL).map(([k, v]) => [v.toLowerCase(), k]));
function parseShown(k, s) {
  s = String(s == null ? "" : s).trim();
  if (s.toLowerCase() === "none") s = "";
  if (k === "start" || k === "end") return s ? parseTimeText(s) : null;
  if (k === "mode") return s ? normMode(s.split("·")[0]) : "";
  if (k === "session") return normSession(s);
  if (k === "attr") return normAttr(s);
  if (k === "days") return parseDays(s).days;
  if (k === "room") return normRoom(s);
  return s;
}
function restoreFromLog(log, rows, ws, h) {
  const byKey = new Map(rows.map((r) => [r.courseCode + "-" + r.section, r]));
  const touched = new Map();
  for (let n = 2; n <= log.rowCount; n++) {
    const v = (i) => cellText(log.getRow(n).getCell(i).value);
    const kind = v(1);
    if (kind !== "Changed" && kind !== "Cancelled") continue;
    const r = byKey.get(normCourse(v(2)) + "-" + v(3));
    const k = LABEL_KEY[v(4).toLowerCase()];
    if (!r || !k) continue;
    if (!touched.has(r)) touched.set(r, { comment: v(7) });
    r.orig[k] = parseShown(k, v(5));
    /* A field the proof has no column for (such as session) only survives in the log. */
    if (!h.map[k]) r[k] = parseShown(k, v(6));
  }
  touched.forEach(({ comment }, r) => {
    const auto = autoNote(r);
    const i = auto ? comment.indexOf(auto) : -1;
    if (i >= 0) {
      r.origComments = comment.slice(0, i).replace(/[;\s]+$/, "").trim();
      r.note = comment.slice(i + auto.length).replace(/^[;\s]+/, "").trim();
    } else r.origComments = comment;
    /* Put the Registrar's values back into the workbook. */
    const row = ws.getRow(r.src);
    const put = (k, val) => {
      const n = h.map[k];
      if (!n) return;
      const c = row.getCell(n);
      c.value = val;
      if (isMarked(c)) setStyle(c, null);
    };
    TRACKED.forEach((k) => {
      const o = r.orig[k];
      if (k === "start" || k === "end") put(k, o == null ? null : o / 1440);
      else if (k === "session") put(k, o && o !== "REG" ? sessionLabel(o) : null);
      else put(k, o === "" || o == null ? null : o);
    });
    put("comments", r.origComments || null);
  });
  return touched.size;
}

/* ---------- Additions worksheet (the Registrar's "Add Only" template) ---------- */
function findAdditionsHeader(ws) {
  for (let r = 1; r <= Math.min(ws.rowCount, 12); r++) {
    const map = {};
    ws.getRow(r).eachCell((c, n) => {
      const t = cellText(c.value).toLowerCase().replace(/[^a-z]/g, "");
      if (t.startsWith("status")) map.status = map.status || n;
      else if (t === "coursecode" || t === "course") map.course = map.course || n;
      else if (t === "section") map.section = map.section || n;
      else if (t === "instructor") map.name = map.name || n;
      else if (t === "cr") map.cr = map.cr || n;
      else if (t === "hr") map.hr = map.hr || n;
      else if (t.startsWith("daysandtimes") || t.startsWith("daystimes")) map.daytime = map.daytime || n;
      else if (t === "room") map.room = map.room || n;
      else if (t.startsWith("specialsection") || t.startsWith("description")) map.desc = map.desc || n;
    });
    if (map.course && map.section && map.daytime) return { row: r, map };
  }
  return null;
}
function labelRight(ws, label) {
  for (let r = 1; r <= Math.min(ws.rowCount, 8); r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= Math.min(row.cellCount, 20); c++) {
      if (cellText(row.getCell(c).value).toLowerCase().replace(/[^a-z]/g, "") !== label) continue;
      for (let k = c + 1; k <= c + 4; k++) { const t = cellText(row.getCell(k).value); if (t) return t; }
    }
  }
  return "";
}
function parseDayTime(s) {
  const t = String(s || "").trim();
  if (!t || /^(tbd|tba)$/i.test(t)) return { days: "", start: null, end: null };
  if (/async/i.test(t) && !/\d/.test(t)) return { days: "", start: null, end: null, async: true };
  const m = /^(.*?)\s*(\d{1,2}(?::\d{2})?\s*[AaPp][Mm])\s*[-–to]+\s*(\d{1,2}(?::\d{2})?\s*[AaPp][Mm])/.exec(t);
  if (!m) return { days: parseDays(t).days, start: null, end: null };
  return { days: parseDays(m[1]).days, start: parseTimeText(m[2].replace(/\s+/g, " ")), end: parseTimeText(m[3].replace(/\s+/g, " ")) };
}
function parseDesc(s) {
  const out = { attr: [], mode: null, session: null };
  String(s || "").split(";").map((x) => x.trim()).filter(Boolean).forEach((p) => {
    const low = p.toLowerCase();
    const mode = MODES.find((m) => m.label.toLowerCase() === low || m.code.toLowerCase() === low);
    const sess = SESSIONS.find((m) => m.code !== "REG" && (m.label.toLowerCase() === low || m.code.toLowerCase() === low));
    if (mode) out.mode = mode.code;
    else if (/^hybrid/i.test(p)) out.mode = /sync/i.test(p) && !/async/i.test(p) ? "HS" : "HY";
    else if (sess) out.session = sess.code;
    else if (/\b(7|8)\s*-?\s*w(ee)?k/i.test(p)) out.session = normSession(p);
    else out.attr.push(p);
  });
  return { ...out, attr: normAttr(out.attr.join("/")) };
}
function readAdditionsSheet(wb) {
  const ws = wb.worksheets[0];
  const h = findAdditionsHeader(ws);
  if (!h) throw new Error("Could not find the Course Code / Section / Day(s) and Time(s) columns of an Additions worksheet.");
  const data = readData(wb);
  const saved = new Map(((data && data.kind === "additions" && data.rows) || []).map((d) => [d.courseCode + "-" + d.section, d]));
  const rows = [];
  for (let n = h.row + 1; n <= ws.rowCount; n++) {
    const row = ws.getRow(n);
    const g = (k) => (h.map[k] ? cellText(row.getCell(h.map[k]).value) : "");
    const course = normCourse(g("course")), section = g("section");
    if (!course || !section) continue;
    const st = g("status").toUpperCase().slice(0, 1);
    if (st === "C") continue;
    const tbd = (v) => (/^(tbd|tba)$/i.test(v) ? "" : v);
    const dt = parseDayTime(g("daytime"));
    const desc = parseDesc(g("desc"));
    const d = saved.get(course + "-" + section) || {};
    const room = normRoom(tbd(g("room")));
    let mode = desc.mode || (dt.async ? "OA" : null) || d.mode || (/^OL-/i.test(room) ? "OS" : "P");
    rows.push(blankRow({
      status: st === "S" ? "S" : "A", courseCode: course, section,
      name: tbd(g("name")), cr: g("cr"), hr: g("hr"),
      days: dt.days, start: dt.start, end: dt.end, room, attr: desc.attr, mode,
      session: desc.session || d.session || "REG",
      release: d.release || "", combined: d.combined || "", note: d.note || "",
    }));
  }
  return { kind: "additions", rows, term: labelRight(ws, "term"), dept: labelRight(ws, "department"), meta: data ? data.meta : null, saved: !!data };
}

/* Opens any .xlsx and works out whether it is a proof or an Additions worksheet. */
async function readWorkbookFile(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf.slice(0));
  const data = readData(wb);
  const ws = wb.worksheets[0];
  const kind = (data && data.kind) || (findHeader(ws) ? "proof" : findAdditionsHeader(ws) ? "additions" : null);
  if (kind === "proof") return readProof(buf, wb);
  if (kind === "additions") return readAdditionsSheet(wb);
  throw new Error("This file doesn’t look like a Registrar proof or an Additions worksheet. A proof has Status, Course, Mtg Start and Days columns; an Additions worksheet has Course Code, Section and Day(s) and Time(s).");
}
