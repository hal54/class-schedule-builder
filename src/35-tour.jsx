/* =====================================================================
   Guided tour: spotlight + popover, steps can switch tabs
===================================================================== */
const TOUR_KEY = "sched-tour-seen-v1";
const TOUR_STEPS = [
  { title: "Welcome to Schedule Builder", body: "Plan a department’s class schedule on a drag-and-drop calendar, then export what the Registrar needs. This tour takes about a minute. Your files never leave your browser.", tab: "calendar" },
  { sel: '[data-tour="import"]', title: "1 · Import", body: "Start a term with the Registrar’s pre-printed proof (.xlsx, or a CSV with the same headers). To continue earlier work, import the two files you exported instead: the annotated proof first, then the Additions worksheet." },
  { sel: '[data-tour="settings"]', title: "2 · Set up your department", body: "Enter your department name and term, your program acronyms (for example ABC, XYZ) and your course attributes. Your programs are shown by default; other programs in the proof stay available as filters." },
  { sel: '[data-tour="tabs"]', title: "Four ways to work", body: "Calendar for drag and drop, Sections for a spreadsheet-style grid, Standby for sections held back, and Changes to review and export. The numbers show how many sections each one holds.", tab: "calendar" },
  { sel: '[data-tour="viewbar"]', fallback: '[data-tour="tabs"]', title: "Calendar", body: "Drag a block to move it, click it to edit it, or click an empty slot to add a section. Choose a day above the calendar to give it the full width when several programs overlap.", tab: "calendar" },
  { sel: '[data-tour="filters"]', title: "Filter what you see", body: "Switch programs on and off, search, show Live or Standby sections, or open Filter to build rules like in Notion: by room, professor, day, time and more. Rules apply to the calendar, the grid and the Standby tab.", tab: "calendar" },
  { sel: '[data-tour="tab-sections"]', title: "Sections grid", body: "Edit any value in place. Press + on a row to add a copy below it. Press ✕ to remove a new section, or to cancel one from the proof (Status C). Problems such as room or instructor conflicts are flagged as you type.", tab: "sections" },
  { sel: '[data-tour="tab-standby"]', title: "Standby sections", body: "Set a section to S to hold its room and time without going live. Group sections into release waves, then press Go live when a wave is ready. “Copy note for Registrar” lists what to activate.", tab: "standby" },
  { sel: '[data-tour="changes"]', fallback: '[data-tour="tab-changes"]', title: "Review and export", body: "Added sections go on the Additions worksheet, and changes to the proof go in an annotated copy of the Registrar’s workbook with highlighted cells and comments. Edit either table here, or Clear all to start over.", tab: "changes" },
  { sel: '[data-tour="exportbar"]', title: "Save your place", body: "Your work is kept in this browser. To continue on another computer, or hand the schedule to a colleague, export both files here: the Additions worksheet and the annotated proof. Later, choose Import and load the annotated proof (1), then the Additions worksheet (2). Changes, cancellations, notes, standby waves and your settings all come back.", tab: "changes" },
  { sel: '[data-tour="undo"]', title: "Undo anything", body: "Every edit can be undone, and redone, with these buttons or Ctrl+Z and Ctrl+Y. Your work saves automatically in this browser.", tab: "calendar" },
  { title: "You’re set", body: "Open this tour again any time with How to use. Start with Import, or try the sample to look around first." },
];

function Tour({ onClose, setTab, hasRows, onSample }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;
  const popRef = useRef(null);
  useEffect(() => { if (step.tab) setTab(step.tab); }, [i]);
  useEffect(() => {
    let raf, t;
    const find = () => (step.sel && document.querySelector(step.sel)) || (step.fallback && document.querySelector(step.fallback)) || null;
    const measure = () => {
      const el = find();
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    t = setTimeout(() => {
      const el = find();
      if (el) el.scrollIntoView({ block: "center", behavior: "auto" });
      raf = requestAnimationFrame(measure);
    }, 80);
    window.addEventListener("resize", measure); window.addEventListener("scroll", measure, true);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [i]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setI((x) => Math.min(TOUR_STEPS.length - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => { popRef.current && popRef.current.querySelector(".btn.primary").focus({ preventScroll: true }); }, [i]);

  const W = Math.min(360, window.innerWidth - 24);
  let style;
  if (rect) {
    const below = rect.top + rect.height + 12 + 190 < window.innerHeight;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - W - 12));
    style = { width: W, left, ...(below ? { top: rect.top + rect.height + 12 } : { bottom: Math.max(12, window.innerHeight - rect.top + 12) }) };
  } else style = { width: W, left: "50%", top: "50%", transform: "translate(-50%,-50%)" };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="How to use Schedule Builder">
      <div className="tour-click" onClick={onClose} />
      {rect ? <div className="tour-spot" style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }} /> : <div className="tour-dim" />}
      <div className="tour-pop" ref={popRef} style={style}>
        <div className="tour-count">Step {i + 1} of {TOUR_STEPS.length}</div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className="tour-dots" aria-hidden>{TOUR_STEPS.map((_, k) => <span key={k} className={k === i ? "on" : ""} />)}</div>
        <div className="tour-actions">
          <button className="btn small" onClick={onClose}>{last ? "Close" : "Skip"}</button>
          <span className="spacer" />
          {last && !hasRows ? <button className="btn small" onClick={() => { onSample(); onClose(); }}>Try the sample</button> : null}
          {i > 0 ? <button className="btn small" onClick={() => setI(i - 1)}>Back</button> : null}
          <button className="btn small primary" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? "Start" : i === 0 ? "Show me" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}
