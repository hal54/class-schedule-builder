# Class Schedule Builder (beta)

Plan a department's class schedule on a drag-and-drop weekly calendar, then export what the Registrar needs: the **Additions worksheet** and an **annotated copy of the pre-printed proof**.

**Open the builder:** https://hal54.github.io/class-schedule-builder/ (once GitHub Pages is enabled for this repository)

New here? A short guided tour opens the first time you visit. Click **How to use** at the top to see it again.

Made for the Media Arts and Technology Department at BMCC (CUNY) and shared for any department to use. Version 0.1.0-beta.

## How it works

1. **Import the proof.** Open the Registrar's pre-printed proof (.xlsx, or a CSV with the same headers: Status, Combined, Course, Room, Mtg Start, Mtg End, Days, Mode, Crse Attr, Name, Comments). Or try the built-in sample.
2. **Choose your programs.** In **Settings**, set your department name, term, program acronyms (for example ANI, MES) and course attributes (OERS, WRIC, HON, WI, ZTC, or your own).
3. **Plan.**
   - **Calendar:** drag a block to move it, click it to edit, click an empty slot to add a section.
   - **Day view:** pick a single day above the calendar (or click a day heading) to give it the full width. Useful when several programs are shown.
   - **Filter:** build rules like in Notion, matched all or any: room, professor, course, program, day, start or end time, status, mode, attribute, combined tag, release, change state and issues. Rules apply to the calendar, the grid and the Standby tab, and are remembered.
   - **Sections:** an inline editable grid with live checks. Use + to add a row below (copied from the one above) or at the end, and ✕ to remove a new section or cancel a proof section.
   - **Standby:** set a section to S to hold its room and time without going live. The Standby tab groups sections into named release waves, and each wave can be set to Active together. “Copy note for Registrar” lists a wave’s sections. Filter the calendar to All, Live only or Standby only.
   - **Add section** suggests a section number from the start time (05xx for online asynchronous), duration presets, free rooms for the chosen time, and CR/HR remembered per course. Room, instructor, course and combined-tag fields offer everything entered before.
   - Room conflicts, instructor double-booking and duplicate sections are flagged as you type. Combined sections move together.
4. **Review and export** from the **Changes** tab. Both worksheets are editable tables there, each with Clear all:
   - **Additions worksheet:** new sections on the Registrar's "Add Only" template, with Term and Department filled in. Choose everything, live sections only, or one standby wave per worksheet.
   - **Annotated proof:** your original workbook with its formatting intact, changed cells highlighted, an automatic change note plus your own note in Comments, cancelled sections marked Status C, and a **Change Log** sheet listing every change and addition.

Every calendar block shows its instructor and room, and any empty field reads “TBD”. In Settings you can also have exports write “TBD” into empty instructor, room and day/time cells (off by default, so blank cells stay blank).

**Modes and sessions:** besides in person, online sync and online async, there are two hybrid modes (in person + async, in person + sync) and three session lengths (regular, 7-week express, 8-week express). Both lists are editable in Settings, so codes can match your Registrar’s. Hybrid and express details go into the Additions worksheet’s Special Section Description and the annotated proof’s Comments.

## Continue later or on another computer

Your work is saved in the browser you use. To pick it up somewhere else, or to hand the schedule to a colleague:

1. Export both files: the **annotated proof** and the **Additions worksheet** (header Export buttons, or the Changes tab).
2. On the other computer, open the builder and choose **Import**.
3. Load the annotated proof in **1 · Proof**, then the Additions worksheet in **2 · Additions worksheet**. Several Additions files can be loaded at once, for example one per standby wave.

Changes, cancellations, notes, standby waves, hybrid and session details, and your department settings come back. The Registrar's original values are restored behind the scenes, so later exports still compare against the original proof.

To make this possible, each export includes a hidden sheet named “Schedule Builder data”. It is safe to leave in the files sent to the Registrar. Annotated proofs exported before this was added can still be imported: their changes are rebuilt from the Change Log sheet, but standby waves are lost.

Undo and redo (Ctrl+Z, Ctrl+Y) cover every edit.

## Privacy

Everything runs in your browser. Files are never uploaded, and your work is saved only in your own browser's storage.

## Build and test

The app is a single `index.html` (React and ExcelJS load from cdnjs). The sample proof and the Additions template are embedded at build time from `sample/`.

```
npm install
npm run build      # writes index.html from src/
npm test           # build, then drive the app in headless Chromium (needs Playwright's browser)
```

Source is in `src/`: `00-core.js` (data model and validation), `10-io.js` (reading and writing Excel), `20-ui-a.jsx` and `30-ui-b.jsx` (components), `40-app.jsx` (app and settings), `style.css`.

## Known limits (beta)

- Dragging needs a mouse or trackpad. On touch screens, edit through the side panel.
- The Additions worksheet writes days and times as text, such as `TuTh 10:00 AM - 11:15 AM`. Check this against what your Registrar expects.
- Built for the proof layout used by BMCC. Other colleges' layouts may need header names adjusted in `src/10-io.js`.
