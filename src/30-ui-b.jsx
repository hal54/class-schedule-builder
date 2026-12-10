/* =====================================================================
   Calendar
===================================================================== */
const HOUR_H = 58, CAL_START = 8 * 60, CAL_END = 22 * 60;
const CAL_DAYS = ["M", "Tu", "W", "Th", "F", "Sa"];
const snap = (m, s = 5) => Math.round(m / s) * s;

function CalendarView({ rows, issues, colors, onOpen, onMove, onCreate, focusDay, setFocusDay }) {
  const drag = useRef(null);
  const justDragged = useRef(false);
  const [hover, setHover] = useState(null);
  const height = ((CAL_END - CAL_START) / 60) * HOUR_H;
  const hours = [];
  for (let m = CAL_START; m < CAL_END; m += 60) hours.push(m);
  const meeting = rows.filter(hasMeeting);
  const loose = rows.filter((r) => !hasMeeting(r) && r.status !== "C");
  const days = focusDay ? [focusDay] : CAL_DAYS;
  const dayItems = {};
  CAL_DAYS.forEach((d) => { dayItems[d] = assignLanes(meeting.filter((r) => splitDays(r.days).includes(d)).map((r) => ({ r, start: Math.max(r.start, CAL_START), end: Math.min(r.end, CAL_END) }))); });
  const laneMax = focusDay ? Math.max(1, ...dayItems[focusDay].map((x) => x.laneCount)) : 1;
  const gridStyle = focusDay
    ? { gridTemplateColumns: "54px minmax(0,1fr)", minWidth: Math.max(480, 54 + laneMax * 150) }
    : null;
  const yToMin = (e, el, off = 0) => {
    const rect = el.getBoundingClientRect();
    return CAL_START + ((e.clientY - rect.top) / HOUR_H) * 60 - off;
  };
  return (
    <div>
      <div className="viewbar" data-tour="viewbar" role="group" aria-label="Calendar view">
        <button type="button" className={!focusDay ? "on" : ""} aria-pressed={!focusDay} onClick={() => setFocusDay(null)}>Week</button>
        {CAL_DAYS.map((d) => <button key={d} type="button" className={focusDay === d ? "on" : ""} aria-pressed={focusDay === d} onClick={() => setFocusDay(focusDay === d ? null : d)}>{DAY_NAME[d]}</button>)}
        {focusDay ? <span className="muted vb-note">{DAY_NAME[focusDay]} at full width · {dayItems[focusDay].length} meeting{dayItems[focusDay].length === 1 ? "" : "s"}</span> : null}
      </div>
      <div className="cal" role="grid" aria-label="Weekly schedule">
        <div className="cal-head" style={gridStyle}>
          <div className="gutter" />
          {days.map((d) => <button type="button" key={d} className={"dayhead" + (CAL_DAYS.indexOf(d) % 2 ? " odd" : "")} title={focusDay ? "Back to the week" : "Show only " + DAY_NAME[d] + " at full width"} onClick={() => setFocusDay(focusDay ? null : d)}>{DAY_NAME[d]}{focusDay ? " · back to week" : ""}</button>)}
        </div>
        <div className="cal-body" style={{ height, ...gridStyle }}>
          <div className="gutter">
            {hours.map((m) => <div key={m} className="hlabel" style={{ top: ((m - CAL_START) / 60) * HOUR_H }}>{fmt12(m).replace(":00", "")}</div>)}
          </div>
          {days.map((d) => {
            const items = dayItems[d];
            const i = CAL_DAYS.indexOf(d);
            return (
              <div key={d} className={"daycol" + (i % 2 ? " odd" : "") + (hover === d ? " over" : "")}
                onClick={(e) => { if (e.target !== e.currentTarget) return; onCreate(d, Math.min(CAL_END - 75, snap(yToMin(e, e.currentTarget), 15))); }}
                onDragOver={(e) => { if (drag.current) { e.preventDefault(); setHover(d); } }}
                onDragLeave={() => setHover((x) => (x === d ? null : x))}
                onDrop={(e) => {
                  e.preventDefault(); setHover(null);
                  const g = drag.current; if (!g) return;
                  const len = g.end - g.start;
                  const ns = Math.max(CAL_START, Math.min(CAL_END - len, snap(yToMin(e, e.currentTarget, g.grab))));
                  onMove(g.id, g.from, d, ns, ns + len);
                }}>
                {hours.map((m) => <div key={m} className="hline" style={{ top: ((m - CAL_START) / 60) * HOUR_H }} />)}
                {items.map(({ r, start, end, lane, laneCount }) => {
                  const iss = issues.get(r.id);
                  const lv = worst(iss);
                  const w = 100 / laneCount;
                  return (
                    <button key={r.id + d} type="button" draggable
                      className={"blk" + (r.status === "C" ? " cx" : "") + (lv ? " " + lv : "") + (r.status === "S" ? " sb" : "")}
                      style={{ top: ((start - CAL_START) / 60) * HOUR_H, height: Math.max(20, ((end - start) / 60) * HOUR_H - 2), left: `calc(${lane * w}% + 2px)`, width: `calc(${w}% - 4px)`, "--c": colors[r.courseCode] || "#667" }}
                      title={`${labelOf(r)}\n${whenOf(r)}\nInstructor: ${r.name || "TBD"}\nRoom: ${r.room || "TBD"}\nMode: ${modeLabel(r.mode)}\nSession: ${sessionLabel(r.session)}`}
                      onDragStart={(e) => {
                        const top = e.currentTarget.getBoundingClientRect().top;
                        drag.current = { id: r.id, from: d, start: r.start, end: r.end, grab: ((e.clientY - top) / HOUR_H) * 60 };
                        e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id);
                        e.currentTarget.classList.add("dragging");
                      }}
                      onDragEnd={(e) => { e.currentTarget.classList.remove("dragging"); drag.current = null; setHover(null); justDragged.current = true; setTimeout(() => (justDragged.current = false), 80); }}
                      onClick={(e) => { e.stopPropagation(); if (!justDragged.current) onOpen(r.id); }}>
                      <span className="b1">{r.courseCode}<i>-{r.section}</i></span>
                      <span className="b2">{fmt12(r.start).replace(" ", "")}–{fmt12(r.end).replace(" ", "")}{r.mode !== "P" && r.mode !== "OS" ? <i className="mt">{r.mode}</i> : null}{(r.session || "REG") !== "REG" ? <i className="mt">{r.session}</i> : null}</span>
                      {((end - start) / 60) * HOUR_H >= 46 ? <span className={"b3" + (r.name ? "" : " tbd")}>{r.name || "TBD"}</span> : null}
                      {((end - start) / 60) * HOUR_H >= 62 ? <span className={"b4" + (r.room ? "" : " tbd")}>{r.room || "TBD"}</span> : null}
                      {r.status === "S" ? <em className="tag sbt">STANDBY</em> : r.isNew ? <em className="tag new">NEW</em> : isChanged(r) ? <em className="tag mod">EDITED</em> : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {loose.length ? (
        <div className="loose">
          <div className="flabel">No meeting time</div>
          <div className="chips">
            {loose.map((r) => <button key={r.id} className="lchip" style={{ "--c": colors[r.courseCode] || "#667" }} onClick={() => onOpen(r.id)}>{labelOf(r)} <i>{r.mode === "OA" ? "async" : "no time"}{r.room ? " · " + r.room : ""}</i></button>)}
          </div>
        </div>) : null}
      <p className="hint">Drag a block to move it. Click it to edit, or click an empty slot to add a section there.</p>
    </div>
  );
}

/* =====================================================================
   Sections grid
===================================================================== */
function GridView({ rows, issues, colors, onPatch, onOpen, onAddRow, onRemove, removeTitle, onRevert, selected, flash, showExport, autoOn, emptyText, addLabel }) {
  const sorted = useMemo(() => rows.slice().sort((a, b) => (a.courseCode ? 0 : 1) - (b.courseCode ? 0 : 1) || a.courseCode.localeCompare(b.courseCode) || a.section.localeCompare(b.section)), [rows]);
  const flashRef = useRef(null);
  useEffect(() => { if (flash && flashRef.current) flashRef.current.scrollIntoView({ block: "center", behavior: "smooth" }); }, [flash]);
  if (!sorted.length) return (
    <div className="empty">{emptyText || "No sections match these filters."}
      {onAddRow ? <div style={{ marginTop: 10 }}><button className="btn small" onClick={() => onAddRow(null)}>+ {addLabel || "Add row"}</button></div> : null}
    </div>);
  return (
    <div className="gridwrap">
      <table className="sg">
        <thead><tr>
          <th>Stat</th><th>Course</th><th>Sec</th><th>Days</th><th>Start</th><th>End</th><th>Room</th><th>Mode</th><th>Session</th><th>Attr</th><th>Instructor</th><th>Combined</th><th>Release</th><th>CR/HR</th><th>Note</th><th />
        </tr></thead>
        <tbody>
          {sorted.map((r) => {
            const iss = issues.get(r.id);
            const ch = new Set(changedFields(r));
            const cls = (k) => (ch.has(k) ? "chg" : "");
            return (
              <React.Fragment key={r.id}>
                <tr ref={flash === r.id ? flashRef : null} className={(flash === r.id ? "flash " : "") + (r.status === "C" ? "cx " : "") + (worst(iss) ? "has-" + worst(iss) + " " : "") + (selected === r.id ? "sel" : "")}>
                  <td><select className={"cell sel-s " + cls("status")} value={r.status} onChange={(e) => onPatch(r.id, { status: e.target.value })} aria-label="Status">{STATUSES.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}</select></td>
                  <td className="cc"><span className="dot" style={{ background: colors[r.courseCode] || "#667" }} />
                    {r.isNew ? <Combo kind="courses" upper placeholder="Course" value={r.courseCode} onCommit={(v) => onPatch(r.id, { courseCode: normCourse(v) })} width={92} /> : <button className="link" onClick={() => onOpen(r.id)}>{r.courseCode}</button>}</td>
                  <td>{r.isNew ? <CommitInput value={r.section} placeholder="Sec" onCommit={(v) => onPatch(r.id, { section: v.trim() })} width={56} /> : <span className="mono">{r.section}</span>}</td>
                  <td><CommitInput className={cls("days")} value={r.days} placeholder="TBD" width={62} title="e.g. TuTh, MW, F" onCommit={(v) => { const p = parseDays(v); if (p.ok) onPatch(r.id, { days: p.days }); }} /></td>
                  <td><TimeInput cls={cls("start")} value={r.start} label="Start" onCommit={(m) => onPatch(r.id, { start: m, ...(m != null && r.end != null && r.end <= m ? { end: m + 75 } : {}) })} /></td>
                  <td><TimeInput cls={cls("end")} value={r.end} label="End" onCommit={(m) => onPatch(r.id, { end: m })} /></td>
                  <td><Combo kind="rooms" className={cls("room")} value={r.room} width={104} onCommit={(v) => onPatch(r.id, { room: normRoom(v) })} /></td>
                  <td><select className={"cell " + cls("mode")} value={r.mode} onChange={(e) => onPatch(r.id, { mode: e.target.value })} aria-label="Mode">{MODES.map((m) => <option key={m.code} value={m.code} title={m.label}>{m.code}</option>)}</select></td>
                  <td><select className={"cell " + cls("session")} value={r.session || "REG"} onChange={(e) => onPatch(r.id, { session: e.target.value })} aria-label="Session">{SESSIONS.map((m) => <option key={m.code} value={m.code} title={m.label}>{m.code}</option>)}</select></td>
                  <td><CommitInput className={cls("attr")} value={r.attr} placeholder="TBD" width={96} upper onCommit={(v) => onPatch(r.id, { attr: normAttr(v) })} /></td>
                  <td><Combo kind="instructors" className={cls("name")} value={r.name} width={140} onCommit={(v) => onPatch(r.id, { name: v.trim() })} /></td>
                  <td><Combo kind="combined" className={cls("combined")} value={r.combined} width={120} onCommit={(v) => onPatch(r.id, { combined: v.trim() })} /></td>
                  <td>{r.status === "S" ? <Combo kind="releases" value={r.release || ""} width={100} placeholder="Wave" onCommit={(v) => onPatch(r.id, { release: v.trim() })} /> : <span className="muted">—</span>}</td>
                  <td>{r.isNew ? <span className="crhr"><CommitInput value={r.cr} placeholder="TBD" width={44} onCommit={(v) => onPatch(r.id, { cr: v.trim() })} /><CommitInput value={r.hr} placeholder="TBD" width={44} onCommit={(v) => onPatch(r.id, { hr: v.trim() })} /></span> : <span className="muted">—</span>}</td>
                  <td><CommitInput value={r.note} width={130} placeholder={isChanged(r) ? "add a note" : ""} onCommit={(v) => onPatch(r.id, { note: v })} /></td>
                  <td className="acts">
                    <button className="icon" title="Edit details" aria-label="Edit details" onClick={() => onOpen(r.id)}>✎</button>
                    {onAddRow ? <button className="icon plus" title="Add a row below, copied from this one" aria-label="Add row below" onClick={() => onAddRow(r.id)}>+</button> : null}
                    {!r.isNew && isChanged(r) && onRevert ? <button className="icon" title="Revert to proof" aria-label="Revert" onClick={() => onRevert(r.id)}>↺</button> : null}
                    {onRemove && !(!r.isNew && r.status === "C" && removeTitle(r).startsWith("Cancel")) ? <button className="icon x" title={removeTitle(r)} aria-label={removeTitle(r)} onClick={() => onRemove(r)}>✕</button> : null}
                  </td>
                </tr>
                {iss || (showExport && exportComment(r, autoOn)) ? (
                  <tr className="msgrow"><td colSpan={16}>
                    {showExport && exportComment(r, autoOn) ? <div className="exp"><b>Comment on export</b> {exportComment(r, autoOn)}</div> : null}
                    <Msgs list={iss} />
                  </td></tr>) : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {onAddRow ? <div className="gridfoot"><button className="btn small" onClick={() => onAddRow(null)}>+ {addLabel || "Add row"}</button></div> : null}
    </div>
  );
}

/* =====================================================================
   Advanced filter panel
===================================================================== */
function RuleValue({ rule, attrOptions, onChange }) {
  const f = fieldDef(rule.field);
  if (!needsValue(rule.op)) return <span className="muted rv-none">no value needed</span>;
  if (f.type === "time") return <TimeInput value={rule.val === "" ? null : +rule.val} label="Time" onCommit={(m) => onChange(m == null ? "" : String(m))} />;
  if (f.type === "enum" || f.type === "day") return (
    <select className="cell" value={rule.val} onChange={(e) => onChange(e.target.value)} aria-label="Value">
      <option value="">Choose…</option>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>);
  if (f.type === "set") return (
    <select className="cell" value={rule.val} onChange={(e) => onChange(e.target.value)} aria-label="Value">
      <option value="">Choose…</option>{attrOptions.map((a) => <option key={a} value={a}>{a}</option>)}
    </select>);
  return f.vocab
    ? <Combo kind={f.vocab} value={rule.val} placeholder="Pick or type" onCommit={(v) => onChange(v)} />
    : <input className="cell" value={rule.val} placeholder="Type a value" onChange={(e) => onChange(e.target.value)} />;
}
function FilterPanel({ filter, setFilter, attrOptions, onClose, matchCount, total }) {
  const upd = (id, p) => setFilter((f) => ({ ...f, rules: f.rules.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  return (
    <div className="fpanel" role="region" aria-label="Advanced filters">
      <div className="fhead">
        <span>Show sections that match</span>
        <div className="seg small" role="group" aria-label="Match mode">
          {[["and", "all"], ["or", "any"]].map(([k, l]) => <button key={k} type="button" className={filter.mode === k ? "on" : ""} aria-pressed={filter.mode === k} onClick={() => setFilter((f) => ({ ...f, mode: k }))}>{l}</button>)}
        </div>
        <span>of these rules</span>
        <span className="muted fcount">{matchCount} of {total} shown</span>
        <button className="icon" onClick={onClose} aria-label="Close filters">✕</button>
      </div>
      {filter.rules.length ? filter.rules.map((rule, i) => {
        const f = fieldDef(rule.field);
        return (
          <div key={rule.id} className="frule">
            <span className="fwhere">{i === 0 ? "Where" : filter.mode === "or" ? "or" : "and"}</span>
            <select className="cell" aria-label="Field" value={rule.field} onChange={(e) => { const nf = fieldDef(e.target.value); upd(rule.id, { field: nf.k, op: OPS[nf.type][0][0], val: "" }); }}>
              {FILTER_FIELDS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
            </select>
            <select className="cell" aria-label="Operator" value={rule.op} onChange={(e) => upd(rule.id, { op: e.target.value })}>
              {OPS[f.type].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <RuleValue rule={rule} attrOptions={attrOptions} onChange={(v) => upd(rule.id, { val: v })} />
            <button className="icon" aria-label="Remove rule" onClick={() => setFilter((x) => ({ ...x, rules: x.rules.filter((y) => y.id !== rule.id) }))}>✕</button>
          </div>);
      }) : <div className="muted fempty">No rules yet. Add one to narrow the calendar, grid and standby list.</div>}
      <div className="ffoot">
        <button className="btn small" onClick={() => setFilter((f) => ({ ...f, rules: [...f.rules, newRule()] }))}>+ Add rule</button>
        {filter.rules.length ? <button className="btn small" onClick={() => setFilter((f) => ({ ...f, rules: [] }))}>Clear all</button> : null}
      </div>
    </div>
  );
}

/* =====================================================================
   Standby tab: plan ahead, release in waves
===================================================================== */
function StandbyView({ rows, issues, colors, onOpen, onPatch, onRename, onGoLive, onCopy, onAdd }) {
  const groups = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => { const k = releaseOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : a[0].localeCompare(b[0], undefined, { numeric: true })));
  }, [rows]);
  return (
    <div className="standby">
      <div className="sb-intro">
        <div>
          <b>Standby sections</b> hold their room and time but are not live. Group them into release waves, then set a wave to Active when it is ready to go live.
        </div>
        <button className="btn primary" onClick={onAdd}>+ Add standby section</button>
      </div>
      {!groups.length ? <div className="empty">No standby sections. Add one here, or set a section’s status to S.</div> : null}
      {groups.map(([label, list]) => (
        <section key={label || "none"} className="card sb-group">
          <header>
            <div className="sb-title">
              <span className="flabel inl">{label ? "Release" : "Not yet assigned"}</span>
              <Combo kind="releases" value={label} width={190} placeholder={label ? "" : "Name this wave"} onCommit={(v) => onRename(list.map((r) => r.id), v.trim())} />
              <span className="count">{list.length}</span>
            </div>
            <div className="sb-actions">
              <button className="btn small" onClick={() => onCopy(label, list)}>Copy note for Registrar</button>
              <button className="btn small primary" onClick={() => onGoLive(list.map((r) => r.id), label)}>Go live ({list.length})</button>
            </div>
          </header>
          <ul className="clist sb-list">
            {list.map((r) => (
              <li key={r.id}>
                <span className="dot" style={{ background: colors[r.courseCode] || "#667" }} />
                <button className="link" onClick={() => onOpen(r.id)}>{labelOf(r)}</button>
                <span className="muted">{whenOf(r)}{r.room ? " · " + r.room : ""}{r.name ? " · " + r.name : ""}</span>
                {r.isNew ? <span className="pill amber">New</span> : isChanged(r) ? <span className="pill amber">Changed</span> : null}
                <Msgs list={(issues.get(r.id) || []).filter((m) => m.level === "err")} />
                <span className="spacer" />
                <button className="btn small" onClick={() => onGoLive([r.id], "")}>Go live</button>
              </li>))}
          </ul>
        </section>))}
    </div>
  );
}

/* =====================================================================
   Changes tab
===================================================================== */
function ChangesView({ rows, colors, autoOn, setAutoOn, onOpen, onPatch, onAddNew, onRemoveAdded, onRevert, onClearAdded, onClearChanges, onExportAdd, onExportProof, hasProof, lastExport, issues, term, dept, addFilter, setAddFilter, releases, flash }) {
  const addedAll = rows.filter((r) => r.isNew && r.status !== "C");
  const addedRows = rows.filter((r) => r.isNew && addMatch(r, addFilter));
  const added = addedRows.filter((r) => r.status !== "C");
  const changed = rows.filter((r) => !r.isNew && isChanged(r));
  const bad = [...issues.entries()].filter(([id, l]) => l.some((m) => m.level === "err") && rows.find((r) => r.id === id && (r.isNew || isChanged(r)))).length;
  return (
    <div className="changes">
      <div className="cardstack" data-tour="changes">
        <section className="card">
          <header><h3>Additions proof</h3><span className="count">{added.length}</span></header>
          <p className="sub">New sections on the Registrar’s “Add Only” worksheet · {term || "no term"} · {dept || "no department"}</p>
          {addedAll.some((r) => r.status === "S") ? (
            <label className="field inlinefield"><span className="flabel">Include in this worksheet</span>
              <select className="cell" value={addFilter} onChange={(e) => setAddFilter(e.target.value)}>
                <option value="all">Everything ({addedAll.length})</option>
                <option value="live">Live sections only ({addedAll.filter((r) => r.status !== "S").length})</option>
                <option value="standby">All standby ({addedAll.filter((r) => r.status === "S").length})</option>
                {releases.map((l) => <option key={l} value={"rel:" + l}>Standby: {l || "not assigned"} ({addedAll.filter((r) => r.status === "S" && releaseOf(r) === l).length})</option>)}
              </select>
            </label>) : null}
          <GridView rows={addedRows} issues={issues} colors={colors} onPatch={onPatch} onOpen={onOpen} onRemove={(r) => onRemoveAdded(r.id)} removeTitle={() => "Remove this section"}
            flash={flash} emptyText="No added sections yet." addLabel="Add section" onAddRow={onAddNew} />
          <footer className="cfoot"><button className="btn primary" disabled={!added.length} onClick={onExportAdd}>Export Additions (.xlsx)</button><button className="btn" disabled={!addedRows.length} onClick={onClearAdded}>Clear all</button>{!added.length ? <span className="why">Add a section to enable this export.</span> : <span className="why">{added.length} section{added.length === 1 ? "" : "s"} will be written.</span>}</footer>
        </section>
        <section className="card">
          <header><h3>Annotated proof</h3><span className="count">{changed.length}</span></header>
          <p className="sub">The Registrar’s original workbook with changed cells highlighted and a comment on each row.</p>
          <label className="toggle"><input type="checkbox" checked={autoOn} onChange={(e) => setAutoOn(e.target.checked)} /> Write an automatic change note in Comments</label>
          <GridView rows={changed} issues={issues} colors={colors} onPatch={onPatch} onOpen={onOpen} onRemove={(r) => onRevert(r.id)} removeTitle={() => "Undo this change (restore the proof’s values)"}
            showExport autoOn={autoOn} emptyText="No changes to the proof yet. Move or edit a section, or set one to Cancel." />
          <footer className="cfoot"><button className="btn primary" disabled={!hasProof} onClick={onExportProof}>Export annotated proof (.xlsx)</button><button className="btn" disabled={!changed.length} onClick={onClearChanges}>Clear all</button>{!hasProof ? <span className="why warn">Import the Registrar’s .xlsx to enable this export.</span> : <span className="why">{changed.length ? `${changed.length} changed section${changed.length === 1 ? "" : "s"} highlighted.` : "No changes yet: the file will match the original."}</span>}</footer>
        </section>
      </div>
      {lastExport ? <p className="hint ok">Last export: <b>{lastExport.name}</b> {lastExport.how === "saved" ? "saved" : "downloaded"} at {lastExport.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Check your browser’s Downloads folder if you don’t see it.</p> : <p className="hint">Exports download as .xlsx files. To continue later or on another computer, export both files, then load them with Import: the annotated proof first, then the Additions worksheet.</p>}
      {bad ? <p className="hint warn">{bad} changed or added section{bad > 1 ? "s have" : " has"} errors. They still export, but review the Issues list first.</p> : null}
      <p className="hint">The annotated proof keeps the Registrar’s formatting and adds a “Change Log” sheet that lists every change and addition.</p>
    </div>
  );
}

/* =====================================================================
   Import dialog: one slot for the proof, one for Additions worksheets
===================================================================== */
function ImportSlot({ step, title, body, accept, multiple, button, status, onFiles, tour }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <section className={"islot" + (over ? " over" : "")} data-tour={tour}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...(e.dataTransfer.files || [])]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); }}>
      <div className="istep">{step}</div>
      <div className="ibody">
        <h4>{title}</h4>
        <p>{body}</p>
        <div className="irow">
          <button type="button" className="btn primary small" onClick={() => ref.current && ref.current.click()}>{button}</button>
          <span className="muted idrop">or drop {multiple ? "files" : "a file"} here</span>
        </div>
        {status ? <div className="istatus">{status}</div> : null}
      </div>
      <input ref={ref} type="file" accept={accept} multiple={!!multiple} hidden
        onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
    </section>
  );
}
function ImportDialog({ onClose, onProof, onAdditions, proofName, nAdded }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal import" role="dialog" aria-modal="true" aria-label="Import files">
        <h3>Import files</h3>
        <ImportSlot step="1" title="Proof" tour="import-proof"
          body="The Registrar’s pre-printed proof (.xlsx or .csv) to start a term, or the annotated proof you exported to pick up where you left off: your changes, cancellations and notes come back with it."
          accept=".xlsx,.csv" button="Choose proof…" onFiles={(f) => onProof(f[0])}
          status={proofName ? <>Loaded: <b>{proofName}</b></> : "No proof loaded yet."} />
        <ImportSlot step="2" title="Additions worksheet" tour="import-additions" multiple
          body="The Additions worksheet you exported. Its sections are added to the schedule, and any already here with the same course and section are updated. You can choose several files, for example one per standby wave."
          accept=".xlsx" button="Choose additions…" onFiles={onAdditions}
          status={nAdded ? <>{nAdded} added section{nAdded === 1 ? "" : "s"} in the schedule now.</> : "No added sections yet."} />
        <div className="resume-note">
          <b>Continuing on another computer?</b> Export both files from the Changes tab first. Then import the annotated proof (1), followed by the Additions worksheet (2).
        </div>
        <div className="mactions"><button className="btn" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
