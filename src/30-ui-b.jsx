/* =====================================================================
   Calendar
===================================================================== */
const HOUR_H = 46, CAL_START = 8 * 60, CAL_END = 22 * 60;
const CAL_DAYS = ["M", "Tu", "W", "Th", "F", "Sa"];
const snap = (m, s = 5) => Math.round(m / s) * s;

function CalendarView({ rows, issues, colors, onOpen, onMove, onCreate }) {
  const drag = useRef(null);
  const justDragged = useRef(false);
  const [hover, setHover] = useState(null);
  const height = ((CAL_END - CAL_START) / 60) * HOUR_H;
  const hours = [];
  for (let m = CAL_START; m < CAL_END; m += 60) hours.push(m);
  const meeting = rows.filter(hasMeeting);
  const loose = rows.filter((r) => !hasMeeting(r) && r.status !== "C");
  const yToMin = (e, el, off = 0) => {
    const rect = el.getBoundingClientRect();
    return CAL_START + ((e.clientY - rect.top) / HOUR_H) * 60 - off;
  };
  return (
    <div>
      <div className="cal" role="grid" aria-label="Weekly schedule">
        <div className="cal-head">
          <div className="gutter" />
          {CAL_DAYS.map((d, i) => <div key={d} className={"dayhead" + (i % 2 ? " odd" : "")}>{DAY_NAME[d]}</div>)}
        </div>
        <div className="cal-body" style={{ height }}>
          <div className="gutter">
            {hours.map((m) => <div key={m} className="hlabel" style={{ top: ((m - CAL_START) / 60) * HOUR_H }}>{fmt12(m).replace(":00", "")}</div>)}
          </div>
          {CAL_DAYS.map((d, i) => {
            const items = assignLanes(meeting.filter((r) => splitDays(r.days).includes(d)).map((r) => ({ r, start: Math.max(r.start, CAL_START), end: Math.min(r.end, CAL_END) })));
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
                      title={`${labelOf(r)}\n${whenOf(r)}\n${r.room || "No room"}${r.name ? "\n" + r.name : ""}`}
                      onDragStart={(e) => {
                        const top = e.currentTarget.getBoundingClientRect().top;
                        drag.current = { id: r.id, from: d, start: r.start, end: r.end, grab: ((e.clientY - top) / HOUR_H) * 60 };
                        e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id);
                        e.currentTarget.classList.add("dragging");
                      }}
                      onDragEnd={(e) => { e.currentTarget.classList.remove("dragging"); drag.current = null; setHover(null); justDragged.current = true; setTimeout(() => (justDragged.current = false), 80); }}
                      onClick={(e) => { e.stopPropagation(); if (!justDragged.current) onOpen(r.id); }}>
                      <span className="b1">{r.courseCode}<i>-{r.section}</i></span>
                      <span className="b2">{fmt12(r.start).replace(" ", "")}–{fmt12(r.end).replace(" ", "")}</span>
                      {end - start >= 70 ? <span className="b3">{r.room}{r.name ? " · " + r.name.split(",")[0] : ""}</span> : null}
                      {r.isNew ? <em className="tag new">NEW</em> : isChanged(r) ? <em className="tag mod">EDITED</em> : null}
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
function GridView({ rows, issues, colors, onPatch, onOpen, onDup, onCancel, onRevert, onDelete, selected, memory }) {
  const sorted = useMemo(() => rows.slice().sort((a, b) => a.courseCode.localeCompare(b.courseCode) || a.section.localeCompare(b.section)), [rows]);
  if (!sorted.length) return <div className="empty">No sections match these filters.</div>;
  return (
    <div className="gridwrap">
      <table className="sg">
        <thead><tr>
          <th>Stat</th><th>Course</th><th>Sec</th><th>Days</th><th>Start</th><th>End</th><th>Room</th><th>Mode</th><th>Attr</th><th>Instructor</th><th>Combined</th><th>CR/HR</th><th>Note</th><th />
        </tr></thead>
        <tbody>
          {sorted.map((r) => {
            const iss = issues.get(r.id);
            const ch = new Set(changedFields(r));
            const cls = (k) => (ch.has(k) ? "chg" : "");
            return (
              <React.Fragment key={r.id}>
                <tr className={(r.status === "C" ? "cx " : "") + (worst(iss) ? "has-" + worst(iss) + " " : "") + (selected === r.id ? "sel" : "")}>
                  <td><select className={"cell sel-s " + cls("status")} value={r.status} onChange={(e) => onPatch(r.id, { status: e.target.value })} aria-label="Status">{STATUSES.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}</select></td>
                  <td className="cc"><span className="dot" style={{ background: colors[r.courseCode] || "#667" }} />
                    {r.isNew ? <Combo kind="courses" upper value={r.courseCode} onCommit={(v) => onPatch(r.id, { courseCode: normCourse(v) })} width={92} /> : <button className="link" onClick={() => onOpen(r.id)}>{r.courseCode}</button>}</td>
                  <td>{r.isNew ? <CommitInput value={r.section} onCommit={(v) => onPatch(r.id, { section: v.trim() })} width={56} /> : <span className="mono">{r.section}</span>}</td>
                  <td><CommitInput className={cls("days")} value={r.days} width={62} title="e.g. TuTh, MW, F" onCommit={(v) => { const p = parseDays(v); if (p.ok) onPatch(r.id, { days: p.days }); }} /></td>
                  <td><TimeInput cls={cls("start")} value={r.start} label="Start" onCommit={(m) => onPatch(r.id, { start: m, ...(m != null && r.end != null && r.end <= m ? { end: m + 75 } : {}) })} /></td>
                  <td><TimeInput cls={cls("end")} value={r.end} label="End" onCommit={(m) => onPatch(r.id, { end: m })} /></td>
                  <td><Combo kind="rooms" className={cls("room")} value={r.room} width={104} onCommit={(v) => onPatch(r.id, { room: normRoom(v) })} /></td>
                  <td><select className={"cell " + cls("mode")} value={r.mode} onChange={(e) => onPatch(r.id, { mode: e.target.value })} aria-label="Mode">{MODES.map((m) => <option key={m.code}>{m.code}</option>)}</select></td>
                  <td><CommitInput className={cls("attr")} value={r.attr} width={96} upper onCommit={(v) => onPatch(r.id, { attr: normAttr(v) })} /></td>
                  <td><Combo kind="instructors" className={cls("name")} value={r.name} width={140} onCommit={(v) => onPatch(r.id, { name: v.trim() })} /></td>
                  <td><Combo kind="combined" className={cls("combined")} value={r.combined} width={120} onCommit={(v) => onPatch(r.id, { combined: v.trim() })} /></td>
                  <td>{r.isNew ? <span className="crhr"><CommitInput value={r.cr} width={34} onCommit={(v) => onPatch(r.id, { cr: v.trim() })} /><CommitInput value={r.hr} width={34} onCommit={(v) => onPatch(r.id, { hr: v.trim() })} /></span> : <span className="muted">—</span>}</td>
                  <td><CommitInput value={r.note} width={130} placeholder={isChanged(r) ? "add a note" : ""} onCommit={(v) => onPatch(r.id, { note: v })} /></td>
                  <td className="acts">
                    <button className="icon" title="Edit details" aria-label="Edit details" onClick={() => onOpen(r.id)}>✎</button>
                    <button className="icon" title="Duplicate as a new section" aria-label="Duplicate" onClick={() => onDup(r.id)}>⧉</button>
                    {r.isNew ? <button className="icon" title="Delete" aria-label="Delete" onClick={() => onDelete(r.id)}>🗑</button>
                      : isChanged(r) ? <button className="icon" title="Revert to proof" aria-label="Revert" onClick={() => onRevert(r.id)}>↺</button>
                      : r.status !== "C" ? <button className="icon" title="Cancel section" aria-label="Cancel section" onClick={() => onCancel(r.id)}>⊘</button> : null}
                  </td>
                </tr>
                {iss ? <tr className="msgrow"><td colSpan={14}><Msgs list={iss} /></td></tr> : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* =====================================================================
   Changes tab
===================================================================== */
function ChangesView({ rows, autoOn, setAutoOn, onOpen, onExportAdd, onExportProof, canSave, issues, term, dept }) {
  const added = rows.filter((r) => r.isNew && r.status !== "C");
  const changed = rows.filter((r) => !r.isNew && isChanged(r));
  const bad = [...issues.entries()].filter(([id, l]) => l.some((m) => m.level === "err") && rows.find((r) => r.id === id && (r.isNew || isChanged(r)))).length;
  return (
    <div className="changes">
      <div className="cards">
        <section className="card">
          <header><h3>Additions proof</h3><span className="count">{added.length}</span></header>
          <p className="sub">New sections on the Registrar’s “Add Only” worksheet · {term || "no term"} · {dept || "no department"}</p>
          {added.length ? <ul className="clist">{added.map((r) => (
            <li key={r.id}><button className="link" onClick={() => onOpen(r.id)}>{labelOf(r)}</button>
              <span className="muted">{whenOf(r)}{r.room ? " · " + r.room : ""}{r.name ? " · " + r.name : ""}</span>
              <Msgs list={(issues.get(r.id) || []).filter((m) => m.kind === "crhr" || m.level === "err")} /></li>))}</ul>
            : <div className="empty small">No added sections yet. Use “Add section”, or click an empty slot on the calendar.</div>}
          <footer><button className="btn primary" disabled={!canSave || !added.length} onClick={onExportAdd}>Export Additions (.xlsx)</button></footer>
        </section>
        <section className="card">
          <header><h3>Annotated proof</h3><span className="count">{changed.length}</span></header>
          <p className="sub">The Registrar’s original workbook with changed cells highlighted and a comment on each row.</p>
          <label className="toggle"><input type="checkbox" checked={autoOn} onChange={(e) => setAutoOn(e.target.checked)} /> Write an automatic change note in Comments</label>
          {changed.length ? <ul className="clist">{changed.map((r) => (
            <li key={r.id}><button className="link" onClick={() => onOpen(r.id)}>{labelOf(r)}</button>
              <span className={"pill " + (r.status === "C" ? "red" : "amber")}>{r.status === "C" ? "Cancel" : "Change"}</span>
              <span className="muted">{exportComment(r, autoOn)}</span></li>))}</ul>
            : <div className="empty small">No changes to the proof yet.</div>}
          <footer><button className="btn primary" disabled={!canSave} onClick={onExportProof}>Export annotated proof (.xlsx)</button></footer>
        </section>
      </div>
      {bad ? <p className="hint warn">{bad} changed or added section{bad > 1 ? "s have" : " has"} errors. They still export, but review the Issues list first.</p> : null}
      <p className="hint">The annotated proof keeps the Registrar’s formatting and adds a “Change Log” sheet that lists every change and addition.</p>
    </div>
  );
}
