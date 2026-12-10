/* =====================================================================
   CORE: constants, time/day helpers, row model, validation
===================================================================== */
const { useState, useEffect, useMemo, useRef, useCallback } = React;

const DAYS = ["M", "Tu", "W", "Th", "F", "Sa", "Su"];
const DAY_NAME = { M: "Mon", Tu: "Tue", W: "Wed", Th: "Thu", F: "Fri", Sa: "Sat", Su: "Sun" };
const DEFAULT_MODES = [
  { code: "P", label: "In person" },
  { code: "OS", label: "Online sync" },
  { code: "OA", label: "Online async" },
  { code: "HY", label: "Hybrid: in person + async" },
  { code: "HS", label: "Hybrid: in person + sync" },
];
const DEFAULT_SESSIONS = [
  { code: "REG", label: "Regular" },
  { code: "7W", label: "7-week express" },
  { code: "8W", label: "8-week express" },
];
/* Live lists, replaced from Settings (mutated in place so every component sees them). */
const MODES = DEFAULT_MODES.map((m) => ({ ...m }));
const SESSIONS = DEFAULT_SESSIONS.map((m) => ({ ...m }));
function applyLists(modes, sessions) {
  const mm = (modes && modes.length ? modes : DEFAULT_MODES), ss = (sessions && sessions.length ? sessions : DEFAULT_SESSIONS);
  MODES.length = 0; mm.forEach((m) => MODES.push({ ...m }));
  SESSIONS.length = 0; ss.forEach((m) => SESSIONS.push({ ...m }));
}
const modeLabel = (c) => (MODES.find((m) => m.code === c) || { label: c }).label;
const sessionLabel = (c) => (SESSIONS.find((m) => m.code === (c || "REG")) || { label: c || "Regular" }).label;
const isHybrid = (c) => /^H/i.test(c || "");
function normSession(s) {
  const t = String(s || "").trim().toLowerCase();
  if (!t) return "REG";
  const exact = SESSIONS.find((x) => x.code.toLowerCase() === t || x.label.toLowerCase() === t);
  if (exact) return exact.code;
  if (/^7/.test(t)) return (SESSIONS.find((x) => /^7/.test(x.code)) || { code: "7W" }).code;
  if (/^8/.test(t)) return (SESSIONS.find((x) => /^8/.test(x.code)) || { code: "8W" }).code;
  return "REG";
}
const STATUSES = [
  { code: "A", label: "A · Active" },
  { code: "S", label: "S · Standby" },
  { code: "C", label: "C · Cancel" },
];
const BASE_ATTRS = ["OERS", "WRIC", "HON", "WI", "ZTC"];
const DURATIONS = [75, 100, 135, 165, 220];
const TIME_FMT = "[$-409]h:mm\\ AM/PM;@";
const TRACKED = ["status", "combined", "room", "days", "start", "end", "mode", "session", "attr", "name"];
const FIELD_LABEL = {
  status: "Status", combined: "Combined", room: "Room", days: "Days", start: "Start", end: "End",
  mode: "Mode", session: "Session", attr: "Attribute", name: "Name",
};
const PALETTE = [
  "#6d5bd0", "#1b86c8", "#c93d8a", "#2b9a5b", "#d38a14", "#d9573a",
  "#4c63d2", "#0f95a3", "#8c9418", "#b3463f", "#7b4fa3", "#3f7f3a",
];

const pad2 = (n) => String(n).padStart(2, "0");
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

function fmt12(m) {
  if (m == null) return "";
  const h = Math.floor(m / 60), mm = m % 60;
  return `${h % 12 || 12}:${pad2(mm)} ${h >= 12 ? "PM" : "AM"}`;
}
const toInput = (m) => (m == null ? "" : `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
function fromInput(s) {
  const m = /^(\d{1,2}):(\d{2})/.exec(s || "");
  return m ? +m[1] * 60 + +m[2] : null;
}
function parseTimeText(t) {
  if (t == null || t === "") return null;
  const s = String(t).trim();
  let m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/.exec(s);
  if (!m) {
    const m2 = /^(\d{1,2})\s*([AaPp][Mm])$/.exec(s);
    if (!m2) return null;
    m = [m2[0], m2[1], "00", m2[2]];
  }
  let h = +m[1];
  const min = +m[2];
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (pm && h !== 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  return h > 23 || min > 59 ? null : h * 60 + min;
}
/* A time cell can arrive as a Date (Excel time), a day-fraction, or text. */
function readTime(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return Math.round(v.getUTCHours() * 60 + v.getUTCMinutes() + v.getUTCSeconds() / 60);
  if (typeof v === "number") {
    const f = v - Math.floor(v);
    return Math.round(f * 1440);
  }
  return parseTimeText(v);
}
function durLabel(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

const DAY_CANON = (w) => {
  const l = w.toLowerCase();
  if (l.startsWith("th")) return "Th";
  if (l.startsWith("tu")) return "Tu";
  if (l.startsWith("sa")) return "Sa";
  if (l.startsWith("su")) return "Su";
  if (l === "r") return "Th";
  if (l === "t") return "Tu";
  return { m: "M", w: "W", f: "F" }[l[0]];
};
const orderDays = (set) => DAYS.filter((d) => set.has(d)).join("");
const splitDays = (s) => (s || "").match(/Th|Tu|Sa|Su|M|W|F/g) || [];
/* Accepts "TuTh", "tu th", "M/W", "Mon, Wed"; returns {days, ok}. */
function parseDays(str) {
  const s = String(str == null ? "" : str).trim();
  if (!s) return { days: "", ok: true };
  /* Whole names or abbreviations, run together or separated: "TuTh", "MWF", "Mon/Wed", "T R". */
  const re = /(thursday|thurs|thur|thu|th|tuesday|tues|tue|tu|saturday|sat|sa|sunday|sun|su|monday|mon|mo|m|wednesday|wed|we|w|friday|fri|fr|f|r|t)\.?[\s,\/&+-]*/iy;
  const set = new Set();
  let i = 0;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) return { days: "", ok: false };
    set.add(DAY_CANON(m[1]));
    i = re.lastIndex;
  }
  return { days: orderDays(set), ok: true };
}

function normCourse(s) {
  const m = /^\s*([A-Za-z]{2,4})\s*(\d{3}[A-Za-z]?)\s*$/.exec(s || "");
  return m ? `${m[1].toUpperCase()} ${m[2].toUpperCase()}` : String(s || "").trim().toUpperCase();
}
const progOf = (code) => (code || "").trim().split(/\s+/)[0] || "";
function normAttr(s) {
  return String(s || "").split(/[\/,;\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean).join("/");
}
const attrKey = (s) => normAttr(s).split("/").filter(Boolean).sort().join("/");
function normMode(s) {
  const t = String(s || "").trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!t) return "P";
  if (["hy", "hybrid", "h", "hybridasync", "hybridasynchronous"].includes(t)) return "HY";
  if (["hs", "hybridsync", "hybridsynchronous"].includes(t)) return "HS";
  if (["p", "inperson", "faceToFace".toLowerCase(), "ftf", "f2f"].includes(t)) return "P";
  if (["os", "onlinesynchronous", "onlinesync", "synchronous", "sync"].includes(t)) return "OS";
  if (["oa", "onlineasynchronous", "onlineasync", "asynchronous", "async"].includes(t)) return "OA";
  return String(s).trim().toUpperCase();
}
const normRoom = (s) => String(s || "").replace(/^\s*BMC\d*\s*-\s*/i, "").trim();
const physicalRoom = (room) => {
  const s = (room || "").trim();
  return !!s && !/^OL-/i.test(s) && !/^(TBA|ONLINE|NONE)$/i.test(s);
};

/* ---------- row model ---------- */
function snapshot(r) {
  const o = {};
  TRACKED.forEach((k) => (o[k] = r[k]));
  return o;
}
function blankRow(over) {
  return {
    id: uid(), src: null, isNew: true, status: "A", combined: "", courseCode: "", section: "",
    room: "", days: "", start: null, end: null, mode: "P", session: "REG", attr: "", name: "", note: "",
    cr: "", hr: "", release: "", origComments: "", orig: null, ...over,
  };
}
const labelOf = (r) => `${r.courseCode || "New section"}${r.section ? "-" + r.section : ""}`;
const hasMeeting = (r) => splitDays(r.days).length > 0 && r.start != null && r.end != null && r.end > r.start;
function whenOf(r) {
  if (!splitDays(r.days).length || r.start == null || r.end == null) return r.mode === "OA" ? "asynchronous" : "no meeting time";
  return `${r.days} ${fmt12(r.start)}–${fmt12(r.end)}`;
}

function sameField(k, a, b) {
  if (k === "attr") return attrKey(a) === attrKey(b);
  if (k === "session") return (a || "REG") === (b || "REG");
  if (k === "start" || k === "end") return (a == null ? null : a) === (b == null ? null : b);
  return String(a || "").trim() === String(b || "").trim();
}
function changedFields(r) {
  if (!r.orig) return [];
  return TRACKED.filter((k) => !sameField(k, r.orig[k], r[k]));
}
const isChanged = (r) => !!r.orig && changedFields(r).length > 0;

function autoNote(r) {
  if (!r.orig) return "";
  const ch = changedFields(r);
  if (!ch.length) return "";
  if (r.status === "C" && r.orig.status !== "C") return "Cancel section";
  const p = [];
  if (ch.includes("status")) p.push(r.status === "S" ? "Change status to Standby" + (r.release ? ` (release: ${r.release})` : "") : `Change status to ${r.status}`);
  if (ch.some((k) => k === "days" || k === "start" || k === "end")) {
    p.push(`Change days/times to ${whenOf(r)} (was ${whenOf(r.orig)})`);
  }
  if (ch.includes("room")) p.push(`Change room to ${r.room || "TBA"} (was ${r.orig.room || "none"})`);
  if (ch.includes("mode")) p.push(`Change mode to ${r.mode} (was ${r.orig.mode})`);
  if (ch.includes("session")) p.push(`Change session to ${sessionLabel(r.session)} (was ${sessionLabel(r.orig.session)})`);
  if (ch.includes("attr")) p.push(`Change attribute to ${r.attr || "none"} (was ${r.orig.attr || "none"})`);
  return p.join("; ");
}
function exportComment(r, autoOn) {
  return [r.origComments, autoOn ? autoNote(r) : "", r.note].map((s) => String(s || "").trim()).filter(Boolean).join("; ");
}

const FIELD_SHOW = {
  days: (v) => v || "none",
  start: (v) => (v == null ? "none" : fmt12(v)),
  end: (v) => (v == null ? "none" : fmt12(v)),
  room: (v) => v || "none",
  attr: (v) => v || "none",
  name: (v) => v || "none",
  combined: (v) => v || "none",
  status: (v) => v || "none",
  mode: (v) => (v ? v + " · " + modeLabel(v) : "none"),
  session: (v) => sessionLabel(v),
};
function diffList(r) {
  return changedFields(r).map((k) => ({ key: k, label: FIELD_LABEL[k], was: FIELD_SHOW[k](r.orig[k]), now: FIELD_SHOW[k](r[k]) }));
}

const addMatch = (r, f) => f === "all" || (f === "live" && r.status !== "S") || (f === "standby" && r.status === "S") || (f.startsWith("rel:") && r.status === "S" && (r.release || "") === f.slice(4));
const releaseOf = (r) => (r.release || "").trim();
/* A released section takes its combined partners with it. */
function withPartners(rows, ids) {
  const set = new Set(ids);
  const tags = new Set(rows.filter((r) => set.has(r.id) && r.combined).map((r) => r.combined));
  rows.forEach((r) => { if (r.combined && tags.has(r.combined) && r.status === "S") set.add(r.id); });
  return set;
}

/* ---------- validation ---------- */
const sameCombined = (a, b) => !!a.combined && a.combined === b.combined;
function overlap(a, b) {
  if (a.start == null || a.end == null || b.start == null || b.end == null) return false;
  const da = splitDays(a.days), db = splitDays(b.days);
  if (!da.some((d) => db.includes(d))) return false;
  return a.start < b.end && b.start < a.end;
}
function validateRow(r, others) {
  const out = [];
  const add = (level, kind, msg) => out.push({ level, kind, msg });
  if (!r.courseCode) add("err", "missing", "Choose a course");
  else if (!/^[A-Z]{2,4} \d{3}[A-Z]?$/.test(r.courseCode)) add("err", "missing", "Course should look like ANI 301");
  if (!r.section) add("err", "missing", "Add a section number");
  if (r.status === "C") return out;
  const hasDays = splitDays(r.days).length > 0;
  if (r.mode !== "OA") {
    if (!hasDays) add("err", "time", "Pick the meeting days");
    if (r.start == null || r.end == null) add("err", "time", "Set a start and end time");
  } else if (hasDays || r.start != null) {
    add("warn", "mode", "Online asynchronous sections normally have no meeting time");
  }
  if (r.start != null && r.end != null && r.end <= r.start) add("err", "time", "End time must be after the start time");
  if ((r.start != null && r.start < 7 * 60) || (r.end != null && r.end > 22 * 60 + 30)) {
    add("warn", "hours", "Meets outside 7:00 AM to 10:30 PM");
  }
  let dupDone = false;
  for (const o of others) {
    if (o.status === "C" || o.id === r.id) continue;
    if (!dupDone && r.section && o.courseCode === r.courseCode && o.section === r.section) {
      add("err", "dup", `${labelOf(o)} already exists`);
      dupDone = true;
    }
    if (sameCombined(r, o) || !overlap(r, o)) continue;
    if (physicalRoom(r.room) && r.room.trim().toLowerCase() === (o.room || "").trim().toLowerCase()) {
      add("err", "room", `${r.room} is also booked by ${labelOf(o)} (${whenOf(o)})`);
    }
    if (r.name && r.name.trim().toLowerCase() === (o.name || "").trim().toLowerCase()) {
      add("err", "instr", `${r.name} is also teaching ${labelOf(o)} (${whenOf(o)})`);
    }
  }
  if (isHybrid(r.mode) && !physicalRoom(r.room)) add("warn", "mode", "Hybrid sections meet in person: add a room");
  if (r.isNew && (!String(r.cr).trim() || !String(r.hr).trim())) add("warn", "crhr", "Add CR and HR for the Additions worksheet");
  return out;
}
function computeIssues(rows) {
  const m = new Map();
  for (const r of rows) {
    const list = validateRow(r, rows);
    if (list.length) m.set(r.id, list);
  }
  return m;
}

/* Next free section number for a course: start time (HHMM), or 05xx for async. */
function suggestSection(rows, courseCode, mode, start, selfId) {
  if (!courseCode) return "";
  const base = mode === "OA" ? "0500" : start != null ? `${pad2(Math.floor(start / 60))}${pad2(start % 60)}` : "";
  if (!base) return "";
  const taken = new Set(rows.filter((r) => r.id !== selfId && r.courseCode === courseCode).map((r) => r.section));
  let n = +base;
  for (let i = 0; i < 40; i++, n++) {
    const s = String(n).padStart(4, "0");
    if (!taken.has(s)) return s;
  }
  return "";
}

/* Rooms that no active section is using at this day/time. */
function freeRooms(rows, cand) {
  if (!hasMeeting(cand)) return null;
  const all = new Map();
  rows.forEach((r) => {
    if (physicalRoom(r.room)) all.set(r.room.trim().toLowerCase(), r.room.trim());
  });
  const busy = new Set();
  rows.forEach((o) => {
    if (o.id === cand.id || o.status === "C" || sameCombined(cand, o) || !overlap(cand, o)) return;
    if (physicalRoom(o.room)) busy.add(o.room.trim().toLowerCase());
  });
  return [...all.entries()].filter(([k]) => !busy.has(k)).map(([, v]) => v);
}

/* Immutable patch that also carries time/room changes to combined partners. */
const PARTNER_FIELDS = ["days", "start", "end", "room", "mode"];
function patchRows(rows, id, patch, withPartners = true) {
  const t = rows.find((r) => r.id === id);
  if (!t) return rows;
  const partners = withPartners && t.combined ? new Set(rows.filter((r) => r.id !== id && r.combined === t.combined).map((r) => r.id)) : new Set();
  const pp = {};
  PARTNER_FIELDS.forEach((k) => { if (k in patch) pp[k] = patch[k]; });
  const hasPP = Object.keys(pp).length > 0;
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : partners.has(r.id) && hasPP ? { ...r, ...pp } : r));
}
const revertRow = (r) => (r.orig ? { ...r, ...r.orig, note: "" } : r);

/* Stable colors: courses of the shown programs first, so neighbours differ. */
function buildColors(rows, programs) {
  const codes = [...new Set(rows.map((r) => r.courseCode).filter(Boolean))];
  codes.sort((a, b) => {
    const pa = programs.includes(progOf(a)) ? 0 : 1, pb = programs.includes(progOf(b)) ? 0 : 1;
    return pa - pb || a.localeCompare(b);
  });
  const m = {};
  codes.forEach((c, i) => (m[c] = PALETTE[i % PALETTE.length]));
  return m;
}

/* Overlap lanes so concurrent classes sit side by side. */
function assignLanes(items) {
  const sorted = items.slice().sort((a, b) => a.start - b.start || a.end - b.end);
  const clusters = [];
  let cur = [], curEnd = -Infinity;
  for (const it of sorted) {
    if (!cur.length || it.start < curEnd) { cur.push(it); curEnd = Math.max(curEnd, it.end); }
    else { clusters.push(cur); cur = [it]; curEnd = it.end; }
  }
  if (cur.length) clusters.push(cur);
  const placed = [];
  for (const cl of clusters) {
    const lanes = [];
    const laneOf = new Map();
    for (const it of cl) {
      let k = lanes.findIndex((end) => end <= it.start);
      if (k === -1) { k = lanes.length; lanes.push(it.end); } else lanes[k] = it.end;
      laneOf.set(it, k);
    }
    cl.forEach((it) => placed.push({ ...it, lane: laneOf.get(it), laneCount: lanes.length }));
  }
  return placed;
}

/* =====================================================================
   Advanced filters (Notion-style rules, matched all/any)
===================================================================== */
const OPS = {
  text: [["is", "is"], ["isnot", "is not"], ["contains", "contains"], ["notcontains", "does not contain"], ["empty", "is empty"], ["notempty", "is not empty"]],
  enum: [["is", "is"], ["isnot", "is not"]],
  day: [["includes", "meets on"], ["excludes", "does not meet on"], ["empty", "has no days"]],
  set: [["includes", "includes"], ["excludes", "does not include"], ["empty", "is empty"], ["notempty", "is not empty"]],
  time: [["before", "is before"], ["after", "is after"], ["is", "is at"]],
};
const FILTER_FIELDS = [
  { k: "room", label: "Room", type: "text", vocab: "rooms", get: (r) => r.room },
  { k: "name", label: "Professor", type: "text", vocab: "instructors", get: (r) => r.name },
  { k: "course", label: "Course", type: "text", vocab: "courses", get: (r) => r.courseCode },
  { k: "program", label: "Program", type: "text", vocab: "programs", get: (r) => progOf(r.courseCode) },
  { k: "section", label: "Section", type: "text", get: (r) => r.section },
  { k: "days", label: "Day", type: "day", options: DAYS.slice(0, 6).map((d) => [d, DAY_NAME[d]]), get: (r) => splitDays(r.days) },
  { k: "start", label: "Start time", type: "time", get: (r) => r.start },
  { k: "end", label: "End time", type: "time", get: (r) => r.end },
  { k: "status", label: "Status", type: "enum", options: [["A", "A · Active"], ["S", "S · Standby"], ["C", "C · Cancel"]], get: (r) => r.status },
  { k: "mode", label: "Mode", type: "enum", get options() { return MODES.map((m) => [m.code, m.label]); }, get: (r) => r.mode },
  { k: "session", label: "Session", type: "enum", get options() { return SESSIONS.map((m) => [m.code, m.label]); }, get: (r) => r.session || "REG" },
  { k: "attr", label: "Attribute", type: "set", options: null, get: (r) => r.attr.split("/").filter(Boolean) },
  { k: "combined", label: "Combined", type: "text", vocab: "combined", get: (r) => r.combined },
  { k: "release", label: "Release", type: "text", vocab: "releases", get: (r) => r.release || "" },
  { k: "state", label: "Change state", type: "enum", options: [["new", "New"], ["changed", "Changed"], ["same", "Unchanged"]], get: (r) => (r.isNew ? "new" : isChanged(r) ? "changed" : "same") },
  { k: "issues", label: "Issues", type: "enum", options: [["err", "Errors"], ["warn", "Warnings only"], ["none", "None"]], get: null },
];
const fieldDef = (k) => FILTER_FIELDS.find((f) => f.k === k) || FILTER_FIELDS[0];
const needsValue = (op) => op !== "empty" && op !== "notempty";
const ruleActive = (rule) => !needsValue(rule.op) || String(rule.val ?? "") !== "";
const newRule = (field = "room") => ({ id: uid(), field, op: OPS[fieldDef(field).type][0][0], val: "" });
function matchRule(r, rule, issues) {
  const f = fieldDef(rule.field);
  const val = String(rule.val ?? "").trim().toLowerCase();
  const eq = (a) => String(a ?? "").trim().toLowerCase() === val;
  if (f.k === "issues") {
    const l = issues.get(r.id), w = !l ? "none" : l.some((m) => m.level === "err") ? "err" : "warn";
    return rule.op === "is" ? w === rule.val : w !== rule.val;
  }
  const v = f.get(r);
  switch (rule.op) {
    case "is": return f.type === "time" ? v != null && v === +rule.val : eq(v);
    case "isnot": return !eq(v);
    case "contains": return String(v ?? "").toLowerCase().includes(val);
    case "notcontains": return !String(v ?? "").toLowerCase().includes(val);
    case "empty": return Array.isArray(v) ? !v.length : v == null || String(v).trim() === "";
    case "notempty": return Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== "";
    case "includes": return v.some((x) => String(x).toLowerCase() === val);
    case "excludes": return !v.some((x) => String(x).toLowerCase() === val);
    case "before": return v != null && v < +rule.val;
    case "after": return v != null && v > +rule.val;
    default: return true;
  }
}
function applyFilter(rows, filter, issues) {
  const rules = (filter.rules || []).filter(ruleActive);
  if (!rules.length) return rows;
  return rows.filter((r) => (filter.mode === "or" ? rules.some((x) => matchRule(r, x, issues)) : rules.every((x) => matchRule(r, x, issues))));
}
function ruleText(rule) {
  const f = fieldDef(rule.field);
  const op = (OPS[f.type].find((o) => o[0] === rule.op) || [, rule.op])[1];
  let v = "";
  if (needsValue(rule.op)) {
    if (f.type === "time") v = fmt12(+rule.val);
    else if (f.options) v = (f.options.find((o) => o[0] === rule.val) || [, rule.val])[1];
    else v = rule.val;
  }
  return `${f.label} ${op}${v ? " " + v : ""}`;
}
