#!/usr/bin/env python3
"""Local companion server for Yearline Plus (pure Python stdlib, single-device).

Features when running locally at http://127.0.0.1:8080:
- Serves Yearline Plus static files (enables PWA service worker too).
- Automatic local disk backup: GET/POST /api/backup -> backup/yearline-autosave.json
  (works in Safari, Chrome, Firefox, Arc without manual file pickers).
- Two-way macOS Calendar.app sync via AppleScript (osascript):
  * GET  /api/calendar/events?start=YYYY-MM-DD&end=YYYY-MM-DD  (read-only from your calendars)
  * POST /api/calendar/push                                     (writes only to a dedicated "Yearline" calendar)
"""

from __future__ import annotations

import argparse
import functools
import json
import mimetypes
import platform
import shutil
import subprocess
import sys
import urllib.parse
from datetime import date, datetime
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent
BACKUP_DIR = ROOT / "backup"
BACKUP_FILE = BACKUP_DIR / "yearline-autosave.json"
CALENDAR_NAME = "Yearline"
TAG_PREFIX = "[yearline-id:"


def has_macos_calendar() -> bool:
    return platform.system() == "Darwin" and shutil.which("osascript") is not None


def _run_osascript(script: str, args: List[str] | None = None, timeout: int = 25) -> str:
    cmd = ["osascript", "-e", script]
    if args:
        cmd.extend(args)
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f"osascript exited with {proc.returncode}")
    return proc.stdout.strip()


def read_macos_calendar_events(start_str: str, end_str: str) -> List[Dict[str, Any]]:
    """Read events across all macOS calendars (excluding the 'Yearline' sync calendar)."""
    start_dt = date.fromisoformat(start_str)
    end_dt = date.fromisoformat(end_str)

    script = """
    on pad2(n)
      if n < 10 then return "0" & (n as string)
      return n as string
    end pad2

    on fmtDate(d)
      return (year of d as string) & "-" & pad2((month of d) as integer) & "-" & pad2(day of d)
    end fmtDate

    on fmtTime(d)
      set secs to time of d
      set hh to secs div 3600
      set mm to (secs mod 3600) div 60
      return pad2(hh) & ":" & pad2(mm)
    end fmtTime

    on run argv
      set sy to (item 1 of argv) as integer
      set sm to (item 2 of argv) as integer
      set sd to (item 3 of argv) as integer
      set ey to (item 4 of argv) as integer
      set em to (item 5 of argv) as integer
      set ed to (item 6 of argv) as integer
      set skipName to item 7 of argv

      set rangeStart to current date
      set day of rangeStart to 1
      set year of rangeStart to sy
      set month of rangeStart to sm
      set day of rangeStart to sd
      set time of rangeStart to 0

      set rangeEnd to current date
      set day of rangeEnd to 1
      set year of rangeEnd to ey
      set month of rangeEnd to em
      set day of rangeEnd to ed
      set time of rangeEnd to 86399

      set outLines to {}
      tell application "Calendar"
        repeat with c in calendars
          set cname to name of c
          if cname is not skipName then
            try
              set evs to (every event of c whose start date ≥ rangeStart and start date ≤ rangeEnd)
              repeat with e in evs
                set evUid to uid of e
                set evSum to summary of e
                set evAll to allday event of e
                set evStart to start date of e
                set evEnd to end date of e
                -- strip tabs/newlines to keep TSV clean
                set evSum to my cleanText(evSum)
                set cnameClean to my cleanText(cname)
                set lineStr to evUid & tab & cnameClean & tab & evSum & tab & my fmtDate(evStart) & tab & my fmtTime(evStart) & tab & my fmtDate(evEnd) & tab & my fmtTime(evEnd) & tab & (evAll as string)
                set end of outLines to lineStr
              end repeat
            end try
          end if
        end repeat
      end tell
      set AppleScript's text item delimiters to linefeed
      return outLines as string
    end run

    on cleanText(t)
      set AppleScript's text item delimiters to {tab, return, linefeed}
      set parts to text items of (t as string)
      set AppleScript's text item delimiters to " "
      return parts as string
    end cleanText
    """

    raw = _run_osascript(
        script,
        [
            str(start_dt.year),
            str(start_dt.month),
            str(start_dt.day),
            str(end_dt.year),
            str(end_dt.month),
            str(end_dt.day),
            CALENDAR_NAME,
        ],
    )
    if not raw:
        return []

    events: List[Dict[str, Any]] = []
    for line in raw.splitlines():
        parts = line.split("\t")
        if len(parts) < 8:
            continue
        uid, cal_name, summary, s_date, s_time, e_date, e_time, all_day_str = parts[:8]
        all_day = all_day_str.lower() == "true"
        events.append(
            {
                "uid": uid.strip(),
                "calendar": cal_name.strip(),
                "summary": summary.strip(),
                "startDate": s_date.strip(),
                "startTime": "" if all_day else s_time.strip(),
                "endDate": e_date.strip(),
                "endTime": "" if all_day else e_time.strip(),
                "allDay": all_day,
            }
        )
    return events


def push_events_to_macos_calendar(events: List[Dict[str, Any]]) -> Dict[str, int]:
    """Upsert Yearline timed events into a dedicated 'Yearline' macOS calendar."""
    ensure_script = """
    on run argv
      set calName to item 1 of argv
      tell application "Calendar"
        if not (exists calendar calName) then
          make new calendar with properties {name:calName}
        end if
      end tell
      return "ok"
    end run
    """
    _run_osascript(ensure_script, [CALENDAR_NAME])

    upsert_script = """
    on run argv
      set calName to item 1 of argv
      set tag to item 2 of argv
      set evTitle to item 3 of argv
      set sy to (item 4 of argv) as integer
      set sm to (item 5 of argv) as integer
      set sd to (item 6 of argv) as integer
      set sSec to (item 7 of argv) as integer
      set durMin to (item 8 of argv) as integer
      set evDesc to item 9 of argv

      set sDate to current date
      set day of sDate to 1
      set year of sDate to sy
      set month of sDate to sm
      set day of sDate to sd
      set time of sDate to sSec
      set eDate to sDate + (durMin * minutes)

      tell application "Calendar"
        tell calendar calName
          set existing to (every event whose description contains tag)
          if (count of existing) > 0 then
            set e to item 1 of existing
            set summary of e to evTitle
            set start date of e to sDate
            set end date of e to eDate
            return "updated"
          else
            make new event at end with properties {summary:evTitle, start date:sDate, end date:eDate, description:evDesc}
            return "created"
          end if
        end tell
      end tell
    end run
    """

    created = 0
    updated = 0
    for ev in events:
        item_id = str(ev.get("id") or "").strip()
        date_str = str(ev.get("date") or "").strip()
        time_str = str(ev.get("time") or "").strip()
        title = str(ev.get("text") or "").strip()
        if not item_id or not date_str or not time_str or not title:
            continue

        d = date.fromisoformat(date_str)
        hh, mm = (int(x) for x in time_str.split(":")[:2])
        s_sec = hh * 3600 + mm * 60
        dur_min = max(5, min(720, int(ev.get("dur") or 60)))
        tag = f"{TAG_PREFIX}{date_str}:{item_id}]"
        desc = f"Synced from Yearline Plus {tag}"

        res = _run_osascript(
            upsert_script,
            [
                CALENDAR_NAME,
                tag,
                title,
                str(d.year),
                str(d.month),
                str(d.day),
                str(s_sec),
                str(dur_min),
                desc,
            ],
        )
        if res == "created":
            created += 1
        elif res == "updated":
            updated += 1

    return {"created": created, "updated": updated}


def _atomic_write_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    tmp.replace(path)


class YearlineHandler(SimpleHTTPRequestHandler):
    """Serves static planner files plus local backup & macOS Calendar API endpoints."""

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        if self.path.startswith("/api/"):
            sys.stdout.write(f"[sync] {self.command} {self.path} -> {args[1] if len(args) > 1 else ''}\n")

    def _send_json(self, status: int, data: Dict[str, Any]) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/status":
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "macos_calendar": has_macos_calendar(),
                    "calendar_name": CALENDAR_NAME,
                    "backup_file": str(BACKUP_FILE.relative_to(ROOT)),
                    "backup_exists": BACKUP_FILE.exists(),
                    "server_time": datetime.now().isoformat(timespec="seconds"),
                },
            )
            return

        if parsed.path == "/api/backup":
            if not BACKUP_FILE.exists():
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "No backup yet"})
                return
            try:
                data = json.loads(BACKUP_FILE.read_text(encoding="utf-8"))
                self._send_json(HTTPStatus.OK, {"ok": True, "data": data})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/calendar/events":
            if not has_macos_calendar():
                self._send_json(HTTPStatus.NOT_IMPLEMENTED, {"ok": False, "error": "macOS Calendar unavailable"})
                return
            qs = urllib.parse.parse_qs(parsed.query)
            today_str = date.today().isoformat()
            start_str = (qs.get("start") or [today_str])[0]
            end_str = (qs.get("end") or [today_str])[0]
            try:
                events = read_macos_calendar_events(start_str, end_str)
                self._send_json(HTTPStatus.OK, {"ok": True, "events": events})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        return super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/backup":
            try:
                payload = self._read_json_body()
                if not isinstance(payload, dict) or not payload.get("v"):
                    self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid Yearline state"})
                    return
                _atomic_write_json(BACKUP_FILE, payload)
                self._send_json(
                    HTTPStatus.OK,
                    {"ok": True, "saved_at": datetime.now().isoformat(timespec="seconds")},
                )
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/calendar/push":
            if not has_macos_calendar():
                self._send_json(HTTPStatus.NOT_IMPLEMENTED, {"ok": False, "error": "macOS Calendar unavailable"})
                return
            try:
                payload = self._read_json_body()
                events = payload.get("events") or []
                if not isinstance(events, list):
                    self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "events must be a list"})
                    return
                counts = push_events_to_macos_calendar(events)
                self._send_json(HTTPStatus.OK, {"ok": True, **counts})
            except Exception as exc:  # noqa: BLE001
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Unknown endpoint"})


def main() -> int:
    parser = argparse.ArgumentParser(description="Yearline Plus local sync server")
    parser.add_argument("--port", type=int, default=8080, help="Port on 127.0.0.1 (default: 8080)")
    args = parser.parse_args()

    mimetypes.add_type("application/manifest+json", ".json")
    handler = functools.partial(YearlineHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    print(f"Yearline Plus running at http://127.0.0.1:{args.port}")
    print(f"Auto-backup file: {BACKUP_FILE}")
    print(f"macOS Calendar auto-sync: {'available' if has_macos_calendar() else 'unavailable (non-macOS)'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
