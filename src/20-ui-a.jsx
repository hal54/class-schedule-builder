/* =====================================================================
   UI building blocks
===================================================================== */
const h = React.createElement;

function useUndoable(initial) {
  const [s, setS] = useState({ past: [], present: initial, future: [] });
  const set = useCallback((fn, coalesceKey) => {
    setS((cur) => {
      const next = typeof fn === "function" ? fn(cur.present) : fn;
      if (next === cur.present) return cur;
      return { past: [...cur.past.slice(-79), cur.present], present: next, future: [] };
    });
  }, []);
  const reset = useCallback((v) => setS({ past: [], present: v, future: [] }), []);
  const undo = useCallback(() => setS((c) => (c.past.length ? { past: c.past.slice(0, -1), present: c.past[c.past.length - 1], future: [c.present, ...c.future] } : c)), []);
  const redo = useCallback(() => setS((c) => (c.future.length ? { past: [...c.past, c.present], present: c.future[0], future: c.future.slice(1) } : c)), []);
  return { state: s.present, set, reset, undo, redo, canUndo: s.past.length > 0, canRedo: s.future.length > 0 };
}

/* Text input that commits on blur or Enter, so typing never reflows the grid. */
function CommitInput({ value, onCommit, className, placeholder, list, width, title, upper }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const done = () => { if (v !== (value ?? "")) onCommit(upper ? v.toUpperCase() : v); };
  return (
    <input className={"cell " + (className || "")} value={v} placeholder={placeholder} list={list} title={title}
      style={width ? { width } : null}
      onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") { setV(value ?? ""); e.target.blur(); } }} />
  );
}
const VocabCtx = React.createContext({});

/* Text field with a suggestion list that opens on focus, filters as you type, and learns from earlier entries. */
function Combo({ kind, value, onCommit, onChange, placeholder, className, width, upper, title }) {
  const vocab = React.useContext(VocabCtx);
  const options = vocab[kind] || [];
  const [v, setV] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [hi, setHi] = useState(-1);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const base = useRef(value ?? "");
  useEffect(() => { setV(value ?? ""); }, [value]);
  const norm = (x) => (upper ? x.toUpperCase() : x);
  const shown = (typed && v ? options.filter((o) => o.toLowerCase().includes(v.toLowerCase()) && o !== v) : options.filter((o) => o !== v || !typed)).slice(0, 60);
  const openList = () => {
    const r = ref.current.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 2, width: Math.max(r.width, 160), up: window.innerHeight - r.bottom < 220, bottom: window.innerHeight - r.top + 2 });
    setOpen(true); setTyped(false); setHi(-1);
    base.current = value ?? "";
  };
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!(e.target && e.target.closest && e.target.closest(".combo-list"))) setOpen(false); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);
  const commit = (x) => { const n = norm(x); setV(n); setOpen(false); if (n !== base.current) { base.current = n; onCommit(n); } };
  return (
    <span className="combo" style={width ? { width } : null}>
      <input ref={ref} className={"cell " + (className || "")} value={v} placeholder={placeholder ?? (kind === "courses" ? "" : "TBD")} title={title} autoComplete="off" role="combobox" aria-expanded={open} aria-autocomplete="list"
        onFocus={openList} onClick={() => !open && openList()}
        onChange={(e) => { const x = norm(e.target.value); setV(x); setTyped(true); setOpen(true); setHi(-1); onChange && onChange(x); }}
        onBlur={() => commit(v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (!open) openList(); else setHi((i) => Math.min(shown.length - 1, i + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => Math.max(-1, i - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); if (open && hi >= 0 && shown[hi]) commit(shown[hi]); else { commit(v); e.target.blur(); } }
          else if (e.key === "Escape") { setV(value ?? ""); setOpen(false); }
        }} />
      {open && pos && shown.length ? (
        <ul className="combo-list" role="listbox" style={{ position: "fixed", left: pos.left, minWidth: pos.width, ...(pos.up ? { bottom: pos.bottom } : { top: pos.top }) }}>
          {shown.map((o, i) => <li key={o} role="option" aria-selected={i === hi} className={i === hi ? "hi" : ""}
            onMouseDown={(e) => { e.preventDefault(); commit(o); }} onMouseEnter={() => setHi(i)}>{o}</li>)}
        </ul>) : null}
    </span>
  );
}

/* Editable list of short tags (program acronyms, attributes). */
function TagEditor({ values, onChange, placeholder, suggestions }) {
  const [t, setT] = useState("");
  const add = (x) => { const n = String(x || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); if (n && !values.includes(n)) onChange([...values, n]); setT(""); };
  return (
    <div>
      <div className="chips">
        {values.map((x) => <span key={x} className="tag-chip">{x}<button type="button" aria-label={"Remove " + x} onClick={() => onChange(values.filter((y) => y !== x))}>✕</button></span>)}
        <input className="cell tag-in" value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(t); } else if (e.key === "Backspace" && !t && values.length) onChange(values.slice(0, -1)); }}
          onBlur={() => t && add(t)} />
      </div>
      {suggestions && suggestions.filter((x) => !values.includes(x)).length ? (
        <div className="chips tight"><span className="flabel inl">Found in your proof</span>
          {suggestions.filter((x) => !values.includes(x)).map((x) => <button key={x} type="button" className="mini" onClick={() => add(x)}>+ {x}</button>)}
        </div>) : null}
    </div>
  );
}

/* Editable list of code + label pairs (modes, sessions). */
function CodeList({ items, onChange, locked }) {
  const [c, setC] = useState(""), [l, setL] = useState("");
  const add = () => {
    const code = c.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!code || items.some((x) => x.code === code)) return;
    onChange([...items, { code, label: l.trim() || code }]); setC(""); setL("");
  };
  return (
    <div className="codelist">
      {items.map((x) => (
        <div key={x.code} className="coderow">
          <span className="code">{x.code}</span>
          <CommitInput value={x.label} onCommit={(v) => onChange(items.map((y) => (y.code === x.code ? { ...y, label: v.trim() || x.code } : y)))} />
          {locked.includes(x.code) ? <span className="icon" aria-hidden />
            : <button type="button" className="icon x" aria-label={"Remove " + x.code} onClick={() => onChange(items.filter((y) => y.code !== x.code))}>✕</button>}
        </div>))}
      <div className="coderow">
        <input className="cell code-in" value={c} placeholder="Code" onChange={(e) => setC(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input className="cell" value={l} placeholder="Label" onChange={(e) => setL(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button type="button" className="btn small" onClick={add}>Add</button>
      </div>
    </div>
  );
}

function TimeInput({ value, onCommit, label, cls }) {
  return (
    <span className={"timewrap" + (value == null ? " isnull" : "")}>
      <input type="time" className={"cell time " + (cls || "")} aria-label={label} step={300} value={toInput(value)}
        onChange={(e) => onCommit(fromInput(e.target.value))} />
      {value == null ? <span className="tbd-over" aria-hidden>TBD</span> : null}
    </span>
  );
}
function Seg({ value, options, onChange, small }) {
  return (
    <div className={"seg" + (small ? " small" : "")} role="group">
      {options.map((o) => (
        <button key={o.code} type="button" className={value === o.code ? "on" : ""} aria-pressed={value === o.code} title={o.label}
          onClick={() => onChange(o.code)}>{o.short || o.code}</button>
      ))}
    </div>
  );
}
function Chip({ on, onClick, children, title }) {
  return <button type="button" className={"chip" + (on ? " on" : "")} aria-pressed={!!on} title={title} onClick={onClick}>{children}</button>;
}
function Field({ label, children, hint, wide }) {
  return <label className={"field" + (wide ? " wide" : "")}><span className="flabel">{label}</span>{children}{hint ? <span className="fhint">{hint}</span> : null}</label>;
}
function Msgs({ list }) {
  if (!list || !list.length) return null;
  return <div className="msgs">{list.map((m, i) => <span key={i} className={"msg " + m.level}>{m.msg}</span>)}</div>;
}
const worst = (list) => (!list ? "" : list.some((m) => m.level === "err") ? "err" : "warn");

function Modal({ title, children, actions, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <div className="mbody">{children}</div>
        <div className="mactions">{actions}</div>
      </div>
    </div>
  );
}

/* =====================================================================
   Section drawer: draft, live validation, helpers, then Save
===================================================================== */
function Drawer({ row, rows, isNewDraft, memory, attrList, onSave, onClose, onDelete, onRevert, autoOn }) {
  const [d, setD] = useState(row);
  const [sectionTouched, setSectionTouched] = useState(!isNewDraft);
  useEffect(() => { setD(row); setSectionTouched(!isNewDraft); }, [row.id]);
  const upd = (p) => setD((x) => ({ ...x, ...p }));
  const others = rows.filter((r) => r.id !== d.id);
  const msgs = validateRow(d, others);
  const rooms = freeRooms(others, d);
  const sug = suggestSection(others, d.courseCode, d.mode, d.start, d.id);
  const duration = d.start != null && d.end != null ? d.end - d.start : null;
  const attrSet = new Set(d.attr.split("/").filter(Boolean));
  const allAttrs = [...new Set([...attrList, ...attrSet])];
  const dayset = new Set(splitDays(d.days));
  const partners = d.combined ? others.filter((r) => r.combined === d.combined) : [];

  const setCourse = (v) => {
    const code = normCourse(v);
    const p = { courseCode: code };
    const mem = memory[code];
    if (mem && d.isNew) { if (!String(d.cr).trim()) p.cr = mem.cr; if (!String(d.hr).trim()) p.hr = mem.hr; }
    const next = { ...d, ...p };
    if (!sectionTouched) p.section = suggestSection(others, code, next.mode, next.start, d.id);
    upd(p);
  };
  const setStart = (m) => {
    const p = { start: m };
    if (m != null && (d.end == null || d.end <= m)) p.end = m + 75;
    else if (m != null && duration) p.end = m + duration;
    if (!sectionTouched) p.section = suggestSection(others, d.courseCode, d.mode, m, d.id);
    upd(p);
  };
  const setMode = (code) => {
    const p = { mode: code };
    if (code === "OA") { p.days = ""; p.start = null; p.end = null; if (!sectionTouched) p.section = suggestSection(others, d.courseCode, "OA", null, d.id); }
    else if (!sectionTouched) p.section = suggestSection(others, d.courseCode, code, d.start, d.id);
    upd(p);
  };
  const toggleDay = (x) => { const s = new Set(dayset); s.has(x) ? s.delete(x) : s.add(x); upd({ days: orderDays(s) }); };
  const toggleAttr = (a) => { const s = new Set(attrSet); s.has(a) ? s.delete(a) : s.add(a); upd({ attr: [...s].join("/") }); };
  const errs = msgs.filter((m) => m.level === "err").length;
  const preview = d.orig ? exportComment({ ...d }, autoOn) : String(d.note || "").trim();
  const diffs = d.orig ? diffList(d) : [];

  return (
    <aside className="drawer" role="dialog" aria-label="Edit section">
      <header className="dhead">
        <div>
          <div className="dtitle">{isNewDraft ? "New section" : labelOf(d)}</div>
          <div className="dsub">{d.isNew ? "Goes on the Additions worksheet" : "From the Registrar proof" + (d.src ? ` · row ${d.src}` : "")}</div>
        </div>
        <button className="icon" onClick={onClose} aria-label="Close">✕</button>
      </header>
      <div className="dbody">
        <div className="grid2">
          <Field label="Course">
            <Combo kind="courses" upper value={d.courseCode} placeholder="e.g. ABC 101" onChange={(x) => upd({ courseCode: x })} onCommit={setCourse} />
          </Field>
          <Field label="Section" hint={sug && sug !== d.section ? null : null}>
            <div className="inline">
              <input className="cell" value={d.section} placeholder="1000" onChange={(e) => { setSectionTouched(true); upd({ section: e.target.value.trim() }); }} />
              {sug && sug !== d.section ? <button type="button" className="btn small" onClick={() => { setSectionTouched(false); upd({ section: sug }); }} title="Start time (HHMM), or 05xx for async">Use {sug}</button> : null}
            </div>
          </Field>
        </div>
        <div className="row">
          <div><div className="flabel">Status</div><Seg value={d.status} options={STATUSES.map((s) => ({ code: s.code, label: s.label }))} onChange={(c) => upd({ status: c })} /></div>
        </div>
        <div>
          <div className="flabel">Mode</div>
          <Seg value={d.mode} options={MODES.map((m) => ({ ...m, short: m.code }))} onChange={setMode} />
          <div className="fhint">{modeLabel(d.mode)}</div>
        </div>
        <div>
          <div className="flabel">Session</div>
          <Seg value={d.session || "REG"} options={SESSIONS.map((m) => ({ ...m, short: m.label }))} onChange={(c) => upd({ session: c })} />
        </div>
        {d.status === "S" ? (
          <Field label="Release plan" hint="Standby sections hold their room and time but are not live. Name the wave they go live with, e.g. “Wave 2” or “Jan 15”.">
            <Combo kind="releases" value={d.release || ""} placeholder="e.g. Wave 2" onChange={(x) => upd({ release: x })} onCommit={(x) => upd({ release: x.trim() })} />
          </Field>) : null}
        {d.mode !== "OA" ? (<>
          <div>
            <div className="flabel">Days</div>
            <div className="chips">{DAYS.slice(0, 6).map((x) => <Chip key={x} on={dayset.has(x)} onClick={() => toggleDay(x)}>{DAY_NAME[x]}</Chip>)}</div>
            <div className="chips tight">
              {[["MW", "M/W"], ["TuTh", "Tu/Th"], ["M", "M"], ["Tu", "Tu"], ["W", "W"], ["Th", "Th"], ["F", "F"], ["Sa", "Sa"]].map(([v, l]) => <button key={v} type="button" className="mini" onClick={() => upd({ days: v })}>{l}</button>)}
            </div>
          </div>
          <div className="grid3">
            <Field label="Start"><TimeInput value={d.start} onCommit={setStart} label="Start" /></Field>
            <Field label="End"><TimeInput value={d.end} onCommit={(m) => upd({ end: m })} label="End" /></Field>
            <Field label="Length"><div className="len">{duration > 0 ? durLabel(duration) : "TBD"}</div></Field>
          </div>
          <div className="chips tight"><span className="flabel inl">Length</span>{DURATIONS.map((m) => <button key={m} type="button" className={"mini" + (duration === m ? " on" : "")} disabled={d.start == null} onClick={() => upd({ end: d.start + m })}>{durLabel(m)}</button>)}</div>
        </>) : <div className="note-line">Online asynchronous: no meeting days or times.</div>}
        <Field label="Room">
          <Combo kind="rooms" value={d.room} placeholder="TBD" onChange={(x) => upd({ room: x })} onCommit={(x) => upd({ room: normRoom(x) })} />
        </Field>
        {rooms ? (
          <div className="chips tight"><span className="flabel inl">Free then</span>
            {rooms.length ? rooms.slice(0, 14).map((x) => <button key={x} type="button" className={"mini" + (d.room === x ? " on" : "")} onClick={() => upd({ room: x })}>{x}</button>) : <span className="fhint">No known room is free at this time</span>}
          </div>) : null}
        <Field label="Instructor"><Combo kind="instructors" value={d.name} placeholder="TBD" onChange={(x) => upd({ name: x })} onCommit={(x) => upd({ name: x.trim() })} /></Field>
        <div>
          <div className="flabel">Course attribute</div>
          <div className="chips">{allAttrs.map((a) => <Chip key={a} on={attrSet.has(a)} onClick={() => toggleAttr(a)}>{a}</Chip>)}</div>
        </div>
        <Field label="Combined with" hint={partners.length ? `Shares time and room with ${partners.map(labelOf).join(", ")}` : "Use the same tag on sections that meet together"}>
          <Combo kind="combined" value={d.combined} placeholder="TBD" onChange={(x) => upd({ combined: x.trim() })} onCommit={(x) => upd({ combined: x.trim() })} />
        </Field>
        {d.isNew ? (
          <div className="grid2">
            <Field label="CR"><input className="cell" inputMode="decimal" value={d.cr} onChange={(e) => upd({ cr: e.target.value })} /></Field>
            <Field label="HR"><input className="cell" inputMode="decimal" value={d.hr} onChange={(e) => upd({ hr: e.target.value })} /></Field>
          </div>) : null}
        <Field label={d.isNew ? "Note" : "Your note for the Registrar"} wide>
          <textarea className="cell" rows={2} value={d.note} placeholder={d.isNew ? "Optional" : "Added after the automatic change note"} onChange={(e) => upd({ note: e.target.value })} />
        </Field>
        {d.origComments ? <div className="fhint">Registrar’s original comment: {d.origComments}</div> : null}
        {diffs.length ? (
          <div className="diffbox">
            <div className="flabel">Changes from the proof</div>
            {diffs.map((x) => <div key={x.key} className="diff"><b>{x.label}</b><span className="was">{x.was}</span><span aria-hidden>→</span><span className="now">{x.now}</span></div>)}
          </div>) : null}
        {preview ? <div className="preview"><div className="flabel">Comment on export</div>{preview}</div> : null}
        <Msgs list={msgs} />
      </div>
      <footer className="dfoot">
        <div className="left">
          {d.isNew && !isNewDraft ? <button className="btn danger" onClick={() => onDelete(d.id)}>Delete</button> : null}
          {!d.isNew && d.orig ? <>
            {d.status !== "C" ? <button className="btn danger" onClick={() => upd({ status: "C" })}>Cancel section</button> : null}
            {isChanged(d) ? <button className="btn" onClick={() => setD(revertRow(d))}>Revert</button> : null}
          </> : null}
        </div>
        <div className="right">
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn primary" disabled={errs > 0 && d.status !== "C" && (!d.courseCode || !d.section)} onClick={() => onSave(d, isNewDraft)}>
            {errs ? "Save with issues" : "Save"}
          </button>
        </div>
      </footer>
    </aside>
  );
}
