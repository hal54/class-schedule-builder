/* =====================================================================
   App
===================================================================== */
const LS_KEY = "ani-sched-v2";
const DOC = "ani-schedule";
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
const fileSafe = (s) => String(s || "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");

function App() {
  const hist = useUndoable({ rows: [], proofBuf: null, proofName: "" });
  const { rows, proofBuf, proofName } = hist.state;
  const [ready, setReady] = useState(false);
  const [tpl, setTpl] = useState(null);
  const [term, setTerm] = useState("");
  const [dept, setDept] = useState("");
  const [autoOn, setAutoOn] = useState(true);
  const [tab, setTab] = useState("calendar");
  const [progs, setProgs] = useState(null);
  const [query, setQuery] = useState("");
  const [showCx, setShowCx] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [toast, setToast] = useState(null);
  const [modal, setModal] = useState(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [dl, setDl] = useState(undefined);
  const [store, setStore] = useState({ db: null, uid: null });
  const [err, setErr] = useState("");
  const [settings, setSettings] = useState({ programs: [], attrs: BASE_ATTRS, configured: false });
  applyLists(settings.modes, settings.sessions);
  const [vocabExtra, setVocabExtra] = useState({ rooms: [], instructors: [], courses: [], combined: [], releases: [], programs: [] });
  const [showSettings, setShowSettings] = useState(false);
  const [focusDay, setFocusDay] = useState(null);
  const [sbMode, setSbMode] = useState("show");
  const [addFilter, setAddFilter] = useState("all");
  const [filter, setFilter] = useState({ mode: "and", rules: [] });
  const [filterOpen, setFilterOpen] = useState(false);
  const [flash, setFlash] = useState(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [lastExport, setLastExport] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const toastTimer = useRef(null);
  const saveTimer = useRef(null);

  const say = useCallback((msg, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, undo });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  /* ---- startup: capabilities, saved state, seed files ---- */
  useEffect(() => {
    let dead = false;
    (async () => {
      let db = null, uid = null, dlApi = null;
      try {
        if (window.claude && window.claude.use) {
          dlApi = await window.claude.use("downloads");
          const user = await window.claude.use("user");
          db = await window.claude.use("db");
          if (user && db) uid = await user.id();
        }
      } catch (e) {}
      if (dead) return;
      setDl(dlApi || null);
      setStore({ db, uid });
      let saved = null;
      try { const t = localStorage.getItem(LS_KEY); if (t) saved = JSON.parse(t); } catch (e) {}
      try {
        if (db && uid) {
          const snap = await db.collection("data/users/" + uid).doc(DOC).get();
          if (snap.exists) { const s = snap.data(); if (!saved || (s.savedAt || 0) > (saved.savedAt || 0)) saved = s; }
        }
      } catch (e) {}
      let tplBuf = null;
      try { tplBuf = unb64(SEED_TPL); } catch (e) {}
      if (dead) return;
      setTpl(tplBuf);
      if (saved && saved.rows && saved.rows.length) {
        let fixed = saved.rows.map((r) => ({ ...r, session: r.session || "REG", orig: r.orig ? { ...r.orig, session: r.orig.session || "REG" } : null }));
        let savedBuf = saved.proofB64 ? unb64(saved.proofB64) : null;
        /* Earlier versions read multi-day cells such as "TuTh" or "MW" as a single day.
           Re-read the saved proof and correct those sections. */
        let nFixed = 0;
        if (savedBuf) {
          try {
            const p = await readProof(savedBuf);
            savedBuf = p.buf || savedBuf;
            const bySrc = new Map(p.rows.map((r) => [r.src, r]));
            fixed = fixed.map((r) => {
              const q = r.src && r.orig ? bySrc.get(r.src) : null;
              if (!q || q.days === r.orig.days) return r;
              nFixed++;
              return { ...r, days: r.days === r.orig.days ? q.days : r.days, orig: { ...r.orig, days: q.days } };
            });
          } catch (e) {}
        }
        hist.reset({ rows: fixed, proofBuf: savedBuf, proofName: saved.proofName || "" });
        if (nFixed) setTimeout(() => say(`Corrected the days of ${nFixed} section${nFixed === 1 ? "" : "s"} that meet on more than one day (for example TuTh)`), 600);
        if (saved.term) setTerm(saved.term);
        if (saved.dept != null) setDept(saved.dept);
        if (saved.autoOn != null) setAutoOn(saved.autoOn);
        setSettings(saved.settings || { programs: ["ANI"], attrs: BASE_ATTRS, configured: true });
        if (saved.vocabExtra) setVocabExtra({ rooms: [], instructors: [], courses: [], combined: [], releases: [], programs: [], ...saved.vocabExtra });
        if (saved.filter && saved.filter.rules) setFilter(saved.filter);
      }
      setReady(true);
      try { if (!localStorage.getItem(TOUR_KEY)) setTourOpen(true); } catch (e) {}
    })();
    return () => { dead = true; };
  }, []);

  /* ---- persistence ---- */
  useEffect(() => {
    if (!ready) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const doc = { rows, proofB64: proofBuf ? b64(proofBuf) : "", proofName, term, dept, autoOn, settings, vocabExtra, filter, savedAt: Date.now() };
      try { localStorage.setItem(LS_KEY, JSON.stringify(doc)); } catch (e) {}
      try { if (store.db && store.uid) await store.db.collection("data/users/" + store.uid).doc(DOC).set(doc); } catch (e) {}
    }, 900);
    return () => clearTimeout(saveTimer.current);
  }, [rows, proofBuf, proofName, term, dept, autoOn, settings, vocabExtra, filter, ready, store]);

  /* ---- derived ---- */
  const allProgs = useMemo(() => { const m = {}; rows.forEach((r) => { const p = progOf(r.courseCode); if (p) m[p] = (m[p] || 0) + 1; }); return m; }, [rows]);
  const activeProgs = progs || (settings.programs.length ? settings.programs : Object.keys(allProgs));
  const chipProgs = [...settings.programs, ...Object.keys(allProgs).filter((p) => !settings.programs.includes(p)).sort()];
  const attrList = useMemo(() => [...new Set([...settings.attrs, ...rows.flatMap((r) => r.attr.split("/").filter(Boolean))])], [settings.attrs, rows]);
  const vocab = useMemo(() => {
    const u = (k, vals) => [...new Set([...(vocabExtra[k] || []), ...vals.filter(Boolean)])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return {
      rooms: u("rooms", rows.map((r) => r.room)), instructors: u("instructors", rows.map((r) => r.name)),
      courses: u("courses", rows.map((r) => r.courseCode)), combined: u("combined", rows.map((r) => r.combined)),
      releases: u("releases", rows.map((r) => releaseOf(r))),
      programs: u("programs", [...settings.programs, ...rows.map((r) => progOf(r.courseCode))]),
    };
  }, [rows, vocabExtra, settings.programs]);
  /* Remember every value ever entered, so lists survive deleted or replaced sections. */
  useEffect(() => {
    if (!ready) return;
    setVocabExtra((x) => {
      let changed = false; const n = { ...x };
      Object.keys(vocab).forEach((k) => { if (vocab[k].length !== (x[k] || []).length) { n[k] = vocab[k]; changed = true; } });
      return changed ? n : x;
    });
  }, [vocab, ready]);
  const issues = useMemo(() => computeIssues(rows), [rows]);
  const colors = useMemo(() => buildColors(rows, activeProgs), [rows, activeProgs.join()]);
  const memory = useMemo(() => { const m = {}; rows.forEach((r) => { if (r.isNew && String(r.cr).trim() && String(r.hr).trim()) m[r.courseCode] = { cr: r.cr, hr: r.hr }; }); return m; }, [rows]);
  const q = query.trim().toLowerCase();
  const visibleBase = useMemo(() => rows.filter((r) => {
    if (!activeProgs.includes(progOf(r.courseCode)) && r.courseCode) return false;
    if (r.status === "C" && !showCx) return false;
    if (sbMode === "hide" && r.status === "S") return false;
    if (sbMode === "only" && r.status !== "S") return false;
    if (q && ![r.courseCode, r.section, r.room, r.name, r.combined].join(" ").toLowerCase().includes(q)) return false;
    return true;
  }), [rows, activeProgs.join(), showCx, q, sbMode]);
  const visible = useMemo(() => applyFilter(visibleBase, filter, issues), [visibleBase, filter, issues]);
  const activeRules = filter.rules.filter(ruleActive);
  const standbyBase = useMemo(() => rows.filter((r) => r.status === "S" && (activeProgs.includes(progOf(r.courseCode)) || !r.courseCode) && (!q || [r.courseCode, r.section, r.room, r.name, r.release].join(" ").toLowerCase().includes(q))), [rows, activeProgs.join(), q]);
  const standbyRows = useMemo(() => applyFilter(standbyBase, filter, issues), [standbyBase, filter, issues]);
  const releases = useMemo(() => [...new Set(rows.filter((r) => r.isNew && r.status === "S").map(releaseOf))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, undefined, { numeric: true }))), [rows]);
  const nAdded = rows.filter((r) => r.isNew && r.status !== "C").length;
  const nChanged = rows.filter((r) => !r.isNew && isChanged(r)).length;
  const issueList = useMemo(() => {
    const out = [];
    rows.forEach((r) => (issues.get(r.id) || []).forEach((m) => out.push({ id: r.id, label: labelOf(r), ...m })));
    return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "err" ? -1 : 1));
  }, [rows, issues]);
  const nErr = issueList.filter((i) => i.level === "err").length;

  /* ---- actions ---- */
  const setRows = (fn) => hist.set((s) => ({ ...s, rows: fn(s.rows) }));
  const patch = (id, p) => setRows((rs) => patchRows(rs, id, p));
  const openRow = (id) => { setDraft(null); setOpenId(id); };
  const move = (id, from, to, ns, ne) => {
    const r = rows.find((x) => x.id === id); if (!r) return;
    const set = new Set(splitDays(r.days)); set.delete(from); set.add(to);
    patch(id, { days: orderDays(set), start: ns, end: ne });
    say(`${labelOf(r)} moved to ${DAY_NAME[to]} ${fmt12(ns)}`, true);
  };
  const goLive = (ids, label) => {
    const set = withPartners(rows, ids);
    setRows((rs) => rs.map((r) => (set.has(r.id) && r.status === "S" ? { ...r, status: "A" } : r)));
    say(`${set.size} section${set.size === 1 ? "" : "s"} set to Active${label ? " · " + label : ""}`, true);
  };
  const renameRelease = (ids, label) => { const s = new Set(ids); setRows((rs) => rs.map((r) => (s.has(r.id) ? { ...r, release: label } : r))); };
  const copyNote = async (label, list) => {
    const txt = `Please change these Standby sections to Active${label ? " (" + label + ")" : ""}:\n` + list.map((r) => `- ${labelOf(r)}  ${whenOf(r)}${r.room ? "  " + r.room : ""}`).join("\n");
    try { await navigator.clipboard.writeText(txt); say("Note copied"); }
    catch (e) { setModal({ title: "Note for the Registrar", body: txt, ok: "Close", pre: true }); }
  };
  const addRow = (afterId) => {
    const base = rows.find((x) => x.id === afterId);
    const mem = base ? memory[base.courseCode] : null;
    const r = blankRow({ courseCode: base ? base.courseCode : "", mode: base ? base.mode : "P", attr: base ? base.attr : "", name: base ? base.name : "", status: base && base.status === "S" ? "S" : "A", release: base && base.status === "S" ? base.release || "" : "", cr: mem ? mem.cr : "", hr: mem ? mem.hr : "" });
    setRows((rs) => [...rs, r]); setFlash(r.id); setTimeout(() => setFlash(null), 2500);
  };
  const removeRow = (r) => (r.isNew ? del(r.id) : cancelRow(r.id));
  const clearAdded = () => {
    const list = rows.filter((r) => r.isNew && addMatch(r, addFilter));
    setModal({ title: `Clear ${list.length} added section${list.length === 1 ? "" : "s"}?`, body: "They are removed from the calendar and from the Additions worksheet. You can undo this right after.", ok: "Clear all", cancel: "Keep",
      onOk: () => { const ids = new Set(list.map((r) => r.id)); setRows((rs) => rs.filter((r) => !ids.has(r.id))); setOpenId(null); say(`${ids.size} added section${ids.size === 1 ? "" : "s"} cleared`, true); } });
  };
  const clearChanges = () => {
    const list = rows.filter((r) => !r.isNew && isChanged(r));
    setModal({ title: `Restore ${list.length} section${list.length === 1 ? "" : "s"} to the proof?`, body: "Every change, cancellation and note on proof sections is undone. Added sections are not affected. You can undo this right after.", ok: "Clear all", cancel: "Keep",
      onOk: () => { setRows((rs) => rs.map((r) => (!r.isNew && isChanged(r) ? revertRow(r) : r))); say(`${list.length} section${list.length === 1 ? "" : "s"} restored`, true); } });
  };
  const cancelRow = (id) => { const r = rows.find((x) => x.id === id); patch(id, { status: "C" }); say(`${labelOf(r)} marked Cancel`, true); };
  const revert = (id) => { setRows((rs) => rs.map((r) => (r.id === id ? revertRow(r) : r))); say("Reverted to the proof", true); };
  const del = (id) => { const r = rows.find((x) => x.id === id); setRows((rs) => rs.filter((x) => x.id !== id)); if (openId === id) setOpenId(null); say(`${labelOf(r)} deleted`, true); };
  const newDraft = (over) => {
    const code = over && over.courseCode ? over.courseCode : (activeProgs.length === 1 ? "" : "");
    const d = blankRow({ ...over, courseCode: code });
    const mem = memory[d.courseCode]; if (mem) { d.cr = mem.cr; d.hr = mem.hr; }
    setOpenId(null); setDraft(d);
  };
  const dup = (id) => {
    const r = rows.find((x) => x.id === id);
    const d = blankRow({ courseCode: r.courseCode, room: r.room, days: r.days, start: r.start, end: r.end, mode: r.mode, attr: r.attr, name: r.name, cr: r.isNew ? r.cr : (memory[r.courseCode] || {}).cr || "", hr: r.isNew ? r.hr : (memory[r.courseCode] || {}).hr || "" });
    d.section = suggestSection(rows, d.courseCode, d.mode, d.start, d.id);
    setOpenId(null); setDraft(d);
  };
  const saveDrawer = (d, isNewDraft) => {
    const clean = { ...d, section: d.section.trim(), courseCode: normCourse(d.courseCode), room: normRoom(d.room), attr: normAttr(d.attr) };
    if (isNewDraft) { setRows((rs) => [...rs, clean]); say(`${labelOf(clean)} added`, true); setDraft(null); setOpenId(null); }
    else { const { id, ...rest } = clean; setRows((rs) => patchRows(rs, id, rest)); say(`${labelOf(clean)} saved`, true); setOpenId(null); }
  };

  /* ---- import ---- */
  const metaNow = () => ({ settings: { programs: settings.programs, attrs: settings.attrs, modes: settings.modes || null, sessions: settings.sessions || null, tbdExport: !!settings.tbdExport }, term, dept, autoOn });
  /* Settings saved in an exported file are used when this browser has none yet (for example, another computer). */
  const applyMeta = (meta, fileTerm, fileDept) => {
    let configured = settings.configured;
    if (meta && meta.settings && !settings.configured) {
      const m = meta.settings;
      setSettings((s) => ({ ...s, ...(m.programs ? { programs: m.programs } : {}), ...(m.attrs ? { attrs: m.attrs } : {}),
        ...(m.modes ? { modes: m.modes } : {}), ...(m.sessions ? { sessions: m.sessions } : {}), tbdExport: !!m.tbdExport, configured: true }));
      if (meta.autoOn != null) setAutoOn(meta.autoOn);
      configured = true;
    }
    const t = (meta && meta.term) || fileTerm, d = (meta && meta.dept) || fileDept;
    if (t && !term.trim()) setTerm(t);
    if (d && !dept.trim()) setDept(d);
    return configured;
  };
  const readFile = async (file) => {
    if (/\.csv$/i.test(file.name)) { const p = readCsv(await file.text()); return { ...p, kind: "proof", buf: null, resumed: 0 }; }
    return readWorkbookFile(await file.arrayBuffer());
  };
  const applyProof = (p, name, keepNew) => {
    const kept = keepNew ? rows.filter((r) => r.isNew) : [];
    hist.reset({ rows: [...p.rows, ...kept], proofBuf: p.buf, proofName: name });
    setProgs(null); setOpenId(null); setDraft(null); setErr(""); setFilter({ mode: "and", rules: [] });
    const configured = applyMeta(p.meta);
    say(p.resumed ? `${name}: ${p.resumed} saved change${p.resumed === 1 ? "" : "s"} restored` : `${p.rows.length} sections loaded from ${name}`);
    if (!configured) { setImportOpen(false); setShowSettings(true); }
  };
  /* Merges parsed Additions worksheets: same course and section updates the existing added section. */
  const mergeAdditions = (base, results) => {
    const next = base.slice();
    let added = 0, updated = 0;
    results.forEach(({ a }) => a.rows.forEach((x) => {
      const i = next.findIndex((r) => r.isNew && r.courseCode === x.courseCode && r.section === x.section);
      if (i >= 0) { next[i] = { ...x, id: next[i].id }; updated++; } else { next.push(x); added++; }
    }));
    return { next, added, updated };
  };
  const applyAdditions = (results) => {
    if (!results.length) return;
    const { added, updated } = mergeAdditions(rows, results);
    setRows((rs) => mergeAdditions(rs, results).next);
    results.forEach(({ a }) => applyMeta(a.meta, a.term, a.dept));
    const names = results.map((x) => x.name).join(", ");
    say(`${names}: ${added} added section${added === 1 ? "" : "s"} loaded${updated ? `, ${updated} updated` : ""}`, true);
  };
  const onProofFile = async (file) => {
    if (!file) return;
    try {
      const p = await readFile(file);
      if (p.kind === "additions") { applyAdditions([{ a: p, name: file.name }]); return; }
      if (!p.rows.length) throw new Error("No sections found. Course cells should look like “ANI 301 - 0900”.");
      const nNew = rows.filter((r) => r.isNew).length;
      if (nNew) setModal({ title: "Replace the proof?", body: `You have ${nNew} added section${nNew === 1 ? "" : "s"}. Keep them with the new proof, or start over with only what’s in this file?${nChanged ? ` Changes made to the current proof (${nChanged}) are replaced either way.` : ""}`,
        actions: [{ label: "Cancel" }, { label: "Start over", onClick: () => applyProof(p, file.name, false) }, { label: `Keep ${nNew} added`, primary: true, onClick: () => applyProof(p, file.name, true) }] });
      else if (nChanged) setModal({ title: "Replace the proof?", body: `The ${nChanged} change${nChanged === 1 ? "" : "s"} made to the current proof will be replaced by this file. Export the annotated proof first if you need them.`,
        actions: [{ label: "Cancel" }, { label: "Replace", primary: true, onClick: () => applyProof(p, file.name, false) }] });
      else applyProof(p, file.name, false);
    } catch (e) { setModal({ title: "Could not import", body: e.message || String(e), ok: "Close" }); }
  };
  const onAdditionFiles = async (files) => {
    const results = [];
    for (const file of files) {
      try {
        if (/\.csv$/i.test(file.name)) throw new Error("Additions worksheets are imported as .xlsx files.");
        const a = await readWorkbookFile(await file.arrayBuffer());
        if (a.kind === "proof") { setModal({ title: "That file is a proof", body: `${file.name} looks like a proof, not an Additions worksheet. Use the Proof option (1) to import it.`, ok: "Close" }); continue; }
        if (!a.rows.length) { say(`${file.name} has no sections to add.`); continue; }
        results.push({ a, name: file.name });
      } catch (e) { setModal({ title: "Could not import " + file.name, body: e.message || String(e), ok: "Close" }); }
    }
    applyAdditions(results);
  };

  const loadSample = async () => {
    const buf = unb64(SEED_PROOF);
    const p = await readProof(buf);
    hist.reset({ rows: p.rows, proofBuf: buf, proofName: "Sample_Fall_2027_Media_Arts_Tech_Proof.xlsx" });
    setSettings({ programs: ["ANI"], attrs: BASE_ATTRS, configured: true });
    setDept("Media Arts & Technology"); setTerm("Fall 2027"); setProgs(null);
  };

  /* ---- export ---- */
  /* Saving: the viewer's download capability when it exists, a normal browser download when the page
     runs in its own tab, and a plain explanation when neither works (an embedded view blocks downloads). */
  const standalone = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
  const browserDownload = (name, data) => {
    const url = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const done = (name, how) => { setLastExport({ name, at: new Date(), how }); say(`${name} ${how === "saved" ? "saved" : "downloaded"}`); };
  const save = async (name, data) => {
    let api = dl;
    if (!api && window.claude && window.claude.use) { try { api = await window.claude.use("downloads"); if (api) setDl(api); } catch (e) {} }
    if (api) {
      try { await api.save({ filename: name, data: data.slice(0) }); return done(name, "saved"); }
      catch (e) {
        const c = e && e.code;
        if (c === "declined") return say("Save cancelled");
        if (!standalone) return setModal({ title: "Could not save the file", body: `${(e && e.message) || c}. If this keeps happening, open the page in its own browser tab and try again.`, ok: "Close" });
      }
    }
    if (standalone) { browserDownload(name, data); return done(name, "downloaded"); }
    setModal({ title: "This view can’t save files", body: "The page is embedded here, and embedded views block downloads. Open it in its own browser tab (or use the GitHub Pages version) and the export buttons will download the .xlsx directly. Your work is saved in this browser and will be there.", ok: "Close" });
  };
  const exportAdd = async () => {
    try { const sfx = addFilter === "all" ? "" : "_" + fileSafe(addFilter === "live" ? "Live" : addFilter === "standby" ? "Standby" : "Standby_" + (addFilter.slice(4) || "unassigned"));
      await save(`${fileSafe(term) || "Term"}_Class_Additions_Worksheet${sfx}.xlsx`, await buildAdditions(tpl, rows.filter((r) => !r.isNew || addMatch(r, addFilter)), term, dept, settings.tbdExport, metaNow())); }
    catch (e) { say("Export failed: " + e.message); }
  };
  const exportProof = async () => {
    try {
      const { buf } = await buildAnnotated(proofBuf, rows, autoOn, term, settings.tbdExport, metaNow());
      const base = (proofName || "Proof.xlsx").replace(/\.xlsx$/i, "");
      await save(`${base}_annotated.xlsx`, buf);
    } catch (e) { say("Export failed: " + e.message); }
  };

  /* ---- keyboard undo/redo ---- */
  useEffect(() => {
    const k = (e) => {
      const t = e.target && e.target.tagName;
      if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? hist.redo() : hist.undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); hist.redo(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const closeTour = () => { setTourOpen(false); try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) {} };
  const drawerRow = draft || rows.find((r) => r.id === openId);

  return (
    <VocabCtx.Provider value={vocab}>
    <div className="app">
      <header className="band">
        <div className="bandtop">
          <div className="brand">
            <div className="logo" aria-hidden>▦</div>
            <div><h1>Schedule Builder <span className="beta">beta</span></h1><div className="bsub">{dept ? dept + " · " : ""}{proofName ? proofName : "No proof loaded"}</div></div>
          </div>
          <div className="meta">
            <label>Term<input className="cell" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
            <label>Department<input className="cell" value={dept} onChange={(e) => setDept(e.target.value)} /></label>
          </div>
          <div className="actions">
            <span className="undo" data-tour="undo"><button className="btn" disabled={!hist.canUndo} onClick={hist.undo} title="Undo (Ctrl+Z)">↶ Undo</button>
            <button className="btn" disabled={!hist.canRedo} onClick={hist.redo} title="Redo (Ctrl+Y)">↷ Redo</button></span>
            <button className="btn" onClick={() => setTourOpen(true)}>How to use</button>
            <button className="btn" data-tour="settings" onClick={() => setShowSettings(true)}>Settings</button>
            <button className="btn" data-tour="import" onClick={() => setImportOpen(true)}>Import</button>
            <button className="btn primary" onClick={() => newDraft({ days: "", mode: "P" })}>+ Add section</button>
          </div>
        </div>
        <div className="stats">
          <div className="stat"><b>{visible.length}</b><span>shown</span></div>
          <div className="stat"><b>{nAdded}</b><span>added</span></div>
          <div className="stat"><b>{nChanged}</b><span>changed</span></div>
          <div className="exportbar" data-tour="exportbar" role="group" aria-label="Export">
            <span className="flabel inl">Export</span>
            <button className="btn small primary" onClick={() => { if (!nAdded) return setModal({ title: "No added sections yet", body: "The Additions worksheet lists sections you add. Use Add section first.", ok: "Close" }); exportAdd(); }}>Additions .xlsx{nAdded ? ` (${nAdded})` : ""}</button>
            <button className="btn small primary" onClick={() => { if (!proofBuf) return setModal({ title: "Import the proof first", body: "The annotated proof is built from the Registrar’s original .xlsx. Use Import to open it.", ok: "Close" }); exportProof(); }}>Annotated proof .xlsx{nChanged ? ` (${nChanged})` : ""}</button>
          </div>
          <button className={"stat btnstat" + (nErr ? " bad" : "")} onClick={() => setIssuesOpen((v) => !v)} aria-expanded={issuesOpen}><b>{nErr}</b><span>{issueList.length - nErr ? `errors · ${issueList.length - nErr} notes` : "errors"}</span></button>
        </div>
        {issuesOpen ? (
          <div className="issues">
            {issueList.length ? issueList.map((i, k) => <button key={k} className={"issue " + i.level} onClick={() => openRow(i.id)}><b>{i.label}</b> {i.msg}</button>) : <div className="muted">No issues found.</div>}
          </div>) : null}
      </header>

      <nav className="tabs" role="tablist" data-tour="tabs">
        {[["calendar", "Calendar", visible.length], ["sections", "Sections", visible.length], ["standby", "Standby", standbyRows.length], ["changes", "Changes", nAdded + nChanged]].map(([k, l, n]) => (
          <button key={k} role="tab" data-tour={"tab-" + k} aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}<span className="badge">{n}</span></button>
        ))}
      </nav>

      <div className="filters" data-tour="filters">
        <div className="chips">
          {chipProgs.map((p) => (
            <Chip key={p} on={activeProgs.includes(p)} onClick={() => setProgs(activeProgs.includes(p) ? activeProgs.filter((x) => x !== p) : [...activeProgs, p])}>{p} <i>{allProgs[p] || 0}</i></Chip>
          ))}
        </div>
        <button type="button" className={"btn small fbtn" + (activeRules.length ? " on" : "")} aria-expanded={filterOpen} onClick={() => { setFilterOpen((v) => !v); if (!filter.rules.length) setFilter((f) => ({ ...f, rules: [newRule()] })); }}>
          ⚲ Filter{activeRules.length ? <span className="badge">{activeRules.length}</span> : null}
        </button>
        <input className="cell search" type="search" placeholder="Search course, room, instructor" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="seg small" role="group" aria-label="Standby sections">
          {[["show", "All"], ["hide", "Live only"], ["only", "Standby only"]].map(([k, l]) => <button key={k} type="button" className={sbMode === k ? "on" : ""} aria-pressed={sbMode === k} onClick={() => setSbMode(k)}>{l}</button>)}
        </div>
        <label className="toggle"><input type="checkbox" checked={showCx} onChange={(e) => setShowCx(e.target.checked)} /> Show cancelled</label>
      </div>
      {filterOpen ? <FilterPanel filter={filter} setFilter={setFilter} attrOptions={attrList} onClose={() => setFilterOpen(false)} matchCount={visible.length} total={visibleBase.length} /> : null}
      {!filterOpen && activeRules.length ? (
        <div className="fchips">
          {activeRules.map((x) => <span key={x.id} className="tag-chip">{ruleText(x)}<button type="button" aria-label="Remove filter" onClick={() => setFilter((f) => ({ ...f, rules: f.rules.filter((y) => y.id !== x.id) }))}>✕</button></span>)}
          <span className="muted">{filter.mode === "or" ? "match any" : "match all"} · {visible.length} of {visibleBase.length}</span>
          <button className="mini" onClick={() => setFilter((f) => ({ ...f, rules: [] }))}>Clear</button>
        </div>) : null}
      {err ? <div className="banner">{err}</div> : null}

      <main className={"main" + (drawerRow ? " withdrawer" : "")}>
        <div className="pane">
          {!ready ? <div className="empty">Loading…</div> : !rows.length ? (
            <div className="welcome">
              <h2>Start with the Registrar’s proof</h2>
              <p>Import your department’s pre-printed proof (.xlsx or .csv). Plan on the calendar, then export the Additions worksheet and an annotated copy of the proof.</p>
              <ol>
                <li>Import the proof from the Registrar.</li>
                <li>Choose your department’s program acronyms in Settings.</li>
                <li>Move, edit and add sections. Everything saves in this browser.</li>
              </ol>
              <p className="welcome-resume"><b>Continuing from another computer?</b> Import the annotated proof you exported, then your Additions worksheet. Your changes, notes and settings come back with them.</p>
              <div className="actions">
                <button className="btn primary" onClick={() => setImportOpen(true)}>Import files</button>
                <button className="btn" onClick={loadSample}>Try the sample (Media Arts &amp; Technology)</button>
              </div>
            </div>
          ) : tab === "calendar" ? (
            <CalendarView rows={visible} issues={issues} colors={colors} onOpen={openRow} onMove={move}
              onCreate={(d, m) => newDraft({ days: d, start: m, end: m + 75, mode: "P" })} focusDay={focusDay} setFocusDay={setFocusDay} />
          ) : tab === "sections" ? (
            <GridView rows={visible} issues={issues} colors={colors} onPatch={patch} onOpen={openRow} onAddRow={addRow} onRemove={removeRow} removeTitle={(r) => (r.isNew ? "Remove this section" : "Cancel this section (Status C)")} onRevert={revert} selected={openId} flash={flash} addLabel="Add row" />
          ) : tab === "standby" ? (
            <StandbyView rows={standbyRows} issues={issues} colors={colors} onOpen={openRow} onPatch={patch} onRename={renameRelease} onGoLive={goLive} onCopy={copyNote} onAdd={() => newDraft({ status: "S", mode: "P" })} />
          ) : (
            <ChangesView rows={rows} colors={colors} onPatch={patch} onAddNew={() => newDraft({ mode: "P" })} onRemoveAdded={del} onRevert={revert} onClearAdded={clearAdded} onClearChanges={clearChanges} flash={flash} autoOn={autoOn} setAutoOn={setAutoOn} onOpen={openRow} onExportAdd={exportAdd} onExportProof={exportProof}
              hasProof={!!proofBuf} lastExport={lastExport} issues={issues} term={term} dept={dept} addFilter={addFilter} setAddFilter={setAddFilter} releases={releases} />
          )}
        </div>
        {drawerRow ? (
          <Drawer key={drawerRow.id} row={drawerRow} rows={rows} isNewDraft={!!draft} memory={memory} attrList={attrList}
            autoOn={autoOn} onSave={saveDrawer} onClose={() => { setDraft(null); setOpenId(null); }} onDelete={del} />
        ) : null}
      </main>

      {toast ? (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo ? <button onClick={() => { hist.undo(); setToast(null); }}>Undo</button> : null}
        </div>) : null}
      {importOpen ? <ImportDialog onClose={() => setImportOpen(false)} onProof={onProofFile} onAdditions={onAdditionFiles} proofName={proofName} nAdded={nAdded} /> : null}
      {tourOpen ? <Tour onClose={closeTour} setTab={setTab} hasRows={rows.length > 0} onSample={loadSample} /> : null}
      {showSettings ? (
        <Modal title="Department settings" onClose={() => { setSettings((s) => ({ ...s, configured: true })); setShowSettings(false); }}
          actions={<button className="btn primary" onClick={() => { setSettings((s) => ({ ...s, configured: true })); setProgs(null); setShowSettings(false); }}>Done</button>}>
          <div className="sform">
            <Field label="Department name"><input className="cell" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="Printed on the Additions worksheet" /></Field>
            <Field label="Term"><input className="cell" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. Fall 2027" /></Field>
            <div><div className="flabel">Your program acronyms</div>
              <TagEditor values={settings.programs} onChange={(v) => setSettings((s) => ({ ...s, programs: v }))} placeholder="Type an acronym, press Enter" suggestions={Object.keys(allProgs).sort()} />
              <div className="fhint">These are shown by default and listed first. Other programs in the proof stay available as filters.</div></div>
            <div><div className="flabel">Instruction modes</div>
              <CodeList items={settings.modes || DEFAULT_MODES} locked={["P", "OA"]} onChange={(v) => setSettings((s) => ({ ...s, modes: v }))} />
              <div className="fhint">Codes match the Registrar’s Mode column. “OA” is treated as having no meeting time; codes starting with H are hybrid and need a room.</div></div>
            <div><div className="flabel">Session lengths</div>
              <CodeList items={settings.sessions || DEFAULT_SESSIONS} locked={["REG"]} onChange={(v) => setSettings((s) => ({ ...s, sessions: v }))} />
              <div className="fhint">Express sessions are listed in the Additions worksheet’s Special Section Description and in the annotated proof’s Comments.</div></div>
            <label className="toggle tbdset"><input type="checkbox" checked={!!settings.tbdExport} onChange={(e) => setSettings((s) => ({ ...s, tbdExport: e.target.checked }))} /> Write “TBD” in empty instructor, room and day/time cells when exporting</label>
            <div><div className="flabel">Course attributes</div>
              <TagEditor values={settings.attrs} onChange={(v) => setSettings((s) => ({ ...s, attrs: v }))} placeholder="Add an attribute, e.g. ZTC" />
              <div className="fhint">Offered as chips when editing a section. Attributes already in the proof are always included.</div></div>
          </div>
        </Modal>) : null}
      {modal ? (
        <Modal title={modal.title} onClose={() => setModal(null)}
          actions={modal.actions ? <>{modal.actions.map((a, i) => <button key={i} className={"btn" + (a.primary ? " primary" : "")} onClick={() => { setModal(null); a.onClick && a.onClick(); }}>{a.label}</button>)}</> : <>{modal.cancel ? <button className="btn" onClick={() => setModal(null)}>{modal.cancel}</button> : null}
            <button className="btn primary" onClick={() => { const f = modal.onOk; setModal(null); f && f(); }}>{modal.ok}</button></>}>
          {modal.pre ? <textarea className="cell" readOnly rows={8} value={modal.body} onFocus={(e) => e.target.select()} /> : <p>{modal.body}</p>}
        </Modal>) : null}
    </div>
    </VocabCtx.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
