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
async function readProof(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf.slice(0));
  const ws = wb.worksheets[0];
  const h = findHeader(ws);
  if (!h) throw new Error("Could not find the Status / Course / Days columns in the first sheet.");
  const rows = [];
  for (let n = h.row + 1; n <= ws.rowCount; n++) {
    const row = ws.getRow(n);
    const r = rowFromCells((k) => (h.map[k] ? row.getCell(h.map[k]).value : null), n);
    if (r) rows.push(r);
  }
  return { rows, sheetName: ws.name };
}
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

async function buildAdditions(tplBuf, rows, term, dept, tbd) {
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

async function buildAnnotated(origBuf, rows, autoOn, term, tbd) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(origBuf.slice(0));
  const ws = wb.worksheets[0];
  const h = findHeader(ws);
  const col = (k) => h.map[k];
  let commentsCol = col("comments");
  if (!commentsCol) {
    commentsCol = ws.getRow(h.row).cellCount + 1;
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
  return { buf: toBuffer(await wb.xlsx.writeBuffer()), changed };
}
