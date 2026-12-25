#!/usr/bin/env python3
"""Optional zero-dependency event sync script for GitHub Pages builds.

Merges curated events from `content/events/seed.json` with any `.ics` feeds
specified in the `EVENTS_ICS_URLS` env var (comma-separated) and writes
static `events.json` matching the frontend `CityEventDto` contract.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path


def unfold_ics(text: str) -> list[str]:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    out: list[str] = []
    for line in lines:
        if line.startswith((" ", "\t")) and out:
            out[-1] += line[1:]
        else:
            out.append(line)
    return out


def unescape_ics_value(val: str) -> str:
    return (
        val.replace("\\n", " ")
        .replace("\\N", " ")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
        .strip()
    )


def format_ics_dt(raw: str) -> str | None:
    s = raw.strip()
    m = re.match(r"^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}T{m.group(4)}:{m.group(5)}:{m.group(6)}Z"
    m = re.match(r"^(\d{4})(\d{2})(\d{2})$", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}T00:00:00Z"
    return None


def parse_ics_events(ics_text: str, source_id: str) -> list[dict]:
    events: list[dict] = []
    current: dict[str, str] | None = None

    for line in unfold_ics(ics_text):
        if line == "BEGIN:VEVENT":
            current = {}
            continue
        if line == "END:VEVENT" and current is not None:
            uid = current.get("UID")
            summary = current.get("SUMMARY")
            start_at = format_ics_dt(current.get("DTSTART", ""))
            if uid and summary and start_at:
                desc = current.get("DESCRIPTION", "")
                events.append(
                    {
                        "source_id": source_id,
                        "external_uid": uid,
                        "title": {"cs": summary, "en": summary},
                        "description": {"cs": desc, "en": desc},
                        "venue": current.get("LOCATION", "Uherské Hradiště"),
                        "category": "general",
                        "start_at": start_at,
                        "end_at": format_ics_dt(current.get("DTEND", "")),
                        "url": current.get("URL"),
                    }
                )
            current = None
            continue
        if current is not None and ":" in line:
            key_part, val_part = line.split(":", 1)
            prop = key_part.split(";", 1)[0].upper()
            current[prop] = unescape_ics_value(val_part)

    return events


def load_seed_events(seed_path: Path) -> list[dict]:
    data = json.loads(seed_path.read_text(encoding="utf-8"))
    out: list[dict] = []
    for ev in data.get("events", []):
        out.append(
            {
                "source_id": "seed",
                "external_uid": ev["external_uid"],
                "title": ev["title"],
                "description": ev["description"],
                "venue": ev["venue"],
                "category": ev.get("category", "general"),
                "start_at": ev["start_at"],
                "end_at": ev.get("end_at"),
                "url": ev.get("url"),
            }
        )
    return out


def fetch_ics(url: str, timeout: int = 12) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "KrokyHradistem-PagesSync/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def main() -> int:
    parser = argparse.ArgumentParser(description="Merge seed events with optional .ics feeds")
    parser.add_argument("--seed", default="content/events/seed.json", type=Path)
    parser.add_argument("--out", default="web/public/data/events.json", type=Path)
    args = parser.parse_args()

    by_uid: dict[str, dict] = {}
    for ev in load_seed_events(args.seed):
        by_uid[ev["external_uid"]] = ev

    urls_env = os.environ.get("EVENTS_ICS_URLS", "").strip()
    urls = [u.strip() for u in urls_env.split(",") if u.strip()]
    fetched_count = 0

    for idx, url in enumerate(urls, start=1):
        try:
            ics_text = fetch_ics(url)
            parsed = parse_ics_events(ics_text, f"ics_{idx}")
            for ev in parsed:
                by_uid[ev["external_uid"]] = ev
            fetched_count += len(parsed)
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            print(f"warn: skipping ICS feed {url}: {exc}", file=sys.stderr)

    merged = sorted(by_uid.values(), key=lambda e: e["start_at"])
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps({"events": merged}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Synced events -> {args.out} ({len(merged)} total, {fetched_count} from ICS)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
