# 2027 Planner - Year of Becoming

Single-device, zero-backend yearly planner built with vanilla HTML/CSS/JS. No accounts, no build step, no data sent anywhere.

## Quick Start

- **Instant (browser-only, manual `.ics` & backup):** Double-click `index.html`.
- **Recommended on macOS (enables automatic backup + two-way Apple Calendar sync + PWA):**
  ```bash
  cd yearline-planner
  python3 server.py
  ```
  Then open `http://127.0.0.1:8080`.
  - Automatically saves a JSON backup to `backup/yearline-autosave.json` on every edit (works in Safari, Chrome, Firefox, and Arc).
  - Automatically reads events from your macOS calendars every 5 minutes and pushes Yearline timed blocks into a dedicated **`Yearline`** calendar in Calendar.app (macOS prompts once for Calendar permission).
  - Pure Python stdlib — zero extra packages needed.

## Key Features & Upgrades

1. **Synced `Map` ↔ `Goals`**: Goal bubbles show live completion rings, steps have checkmarks right on the mind-map, and adding/renaming/deleting syncs automatically in both directions.
2. **Focus Timer & Top 3 Priorities**: Pin up to 3 daily must-win priorities (weighted 2× in your completion ring) and click play on any task to run a 15/25/50-minute focus timer with a gentle chime and automatic daily focus tracking.
3. **System Calendar Integration (`.ics`)**:
   - **Export** Today, This Week, or All Scheduled events (plus recurring weekly blocks as `RRULE` with configurable `VALARM` reminders) — double-click the downloaded `.ics` file to add directly to Apple Calendar, Outlook, or Google Calendar.
   - **Import** any `.ics` file from your system calendar back into the planner (deduplicated by `UID`).
4. **Smarter Natural-Language Parsing**: Supports dates (`"Jan 15"`, `"2027-02-01"`, `"in 3 days"`), weekdays (`"next tue"`), durations (`"45 min"`, `"1.5h"`), times (`"4pm"`, `"16:30"`), and recurring schedules (`"Gym every mon wed fri 7am"` / `"Standup every weekday 10am"`).
5. **Closed Feedback Loop**:
   - **Yesterday carry-over banner** with one-click *Move to today*, *Send to list*, or *Dismiss*.
   - **Private local insights** on the `Year` screen (sleep vs mood, strongest/toughest weekday, most consistent habit, focus minutes).
   - **AI Setup + 30-Day Review prompts** in `Me` (fenced-JSON-safe parser).
6. **Backup Safety & Mobile Polish**:
   - File System Access API auto-save linking (Chrome/Edge/Brave) + JSON export/import + last-backup reminder banner.
   - Responsive mobile layout with bottom navigation bar and PWA manifest.
