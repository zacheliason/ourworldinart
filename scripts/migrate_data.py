#!/usr/bin/env python3
"""Migrate the original public JSON files into the normalized data model."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
DATA = ROOT / "data"


def read_json(path: Path):
    return json.loads(path.read_text())


artworks = read_json(PUBLIC / "artworks.json")
legacy_locations = read_json(PUBLIC / "locations.json")
artist_pages = read_json(PUBLIC / "artists_wikipedia.json")
old_meta_path = PUBLIC / "data" / "meta.json"
old_meta = read_json(old_meta_path) if old_meta_path.exists() else {}
last_updated = old_meta.get("last_updated", "2024-11-26T00:00:00Z")

locations = {}
for legacy_id, values in legacy_locations.items():
    location_id = f"legacy-location:{legacy_id}"
    locations[location_id] = {
        "location_id": location_id,
        "latitude": values[0],
        "longitude": values[1],
        "name": values[2],
        "header": values[3],
    }

registry = []
runtime_artworks = []
history = []
for index, original in enumerate(artworks):
    legacy_location_id = str(original.get("location_id"))
    location_id = f"legacy-location:{legacy_location_id}"
    artwork_id = original.get("qid") or f"legacy:{index}"
    record = dict(original)
    record.pop("location_id", None)
    record.pop("qid", None)
    record["artwork_id"] = artwork_id
    record["location_id"] = location_id
    record["source_refs"] = {
        key: record.pop(key)
        for key in ("met_id", "artic_id", "cleveland_id")
        if record.get(key)
    }
    for key in ("met_id", "artic_id", "cleveland_id"):
        record.pop(key, None)
    registry.append(record)
    runtime_artworks.append(record)
    history.append({
        "artwork_id": artwork_id,
        "datetime": last_updated,
        "location_id": location_id,
        "source": "legacy-2024",
    })

meta = {
    "last_updated": last_updated,
    "artwork_count": len(runtime_artworks),
    "location_count": len(locations),
    "snapshot_count": len(history),
    "unchecked_count": 0,
    "sources": {"legacy-2024": len(history)},
}
runtime = {
    "meta": meta,
    "locations": locations,
    "artworks": runtime_artworks,
    "artist_pages": artist_pages,
    "recent_moves": [],
}

(DATA / "history").mkdir(parents=True, exist_ok=True)
(PUBLIC / "data").mkdir(parents=True, exist_ok=True)
(DATA / "registry.json").write_text(json.dumps(registry, indent=2) + "\n")
(DATA / "locations.json").write_text(json.dumps(locations, indent=2) + "\n")
(DATA / "history" / "2024-11.jsonl").write_text(
    "".join(json.dumps(row) + "\n" for row in history)
)
(PUBLIC / "data.json").write_text(json.dumps(runtime, indent=2) + "\n")
(PUBLIC / "data" / "meta.json").write_text(json.dumps(meta, indent=2) + "\n")

print(f"Migrated {len(runtime_artworks)} artworks and {len(locations)} locations")
