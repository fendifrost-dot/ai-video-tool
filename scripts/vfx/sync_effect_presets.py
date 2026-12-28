#!/usr/bin/env python3
"""Build the effect catalog from library.EFFECTS and recipes.RECIPES.

params_defaults are always empty. Example numbers in EFFECTS are property names
in the schema only: a job does not inherit them.

  python3 scripts/vfx/sync_effect_presets.py --check
  python3 scripts/vfx/sync_effect_presets.py --write

--check compares scripts/vfx/effect_catalog.json to the code. The SQL seed is
idempotent: a slug already in effect_catalog is not inserted again, and
sync_effect_presets skips a preset the user already has at version 1.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CATALOG_PATH = os.path.join(HERE, "effect_catalog.json")
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts", "style"))

import library  # noqa: E402
import recipes  # noqa: E402


def _json_type(value: object) -> str:
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "string"


def _schema(params: dict) -> dict:
    # Keys only. The example values in EFFECTS are not defaults and are not copied.
    properties = {key: {"type": _json_type(value)} for key, value in params.items()}
    return {"type": "object", "additionalProperties": True, "required": [], "properties": properties}


FIRE_SIM_PARAMS = {
    "camera": "object", "emitters": "array", "floor_z": "number", "wind": "array", "quality": "string",
    "light": "object", "seed": "integer", "height_m": "number", "frames": "integer", "grain": "string",
    "matte": "boolean",
}


def catalog_rows() -> list[dict]:
    rows = []
    effect_slugs = set(library.EFFECTS)
    for slug, spec in library.EFFECTS.items():
        rows.append({
            "slug": slug,
            "name": slug.replace("_", " "),
            "family": "effect",
            "code_ref": f"scripts/vfx/library.py:{spec['fn']}",
            "params_schema": _schema(spec.get("params") or {}),
            "params_defaults": {},
        })
    # a real gas simulation, not a frame function: it runs Blender (scripts/vfx/fire_sim_job.py)
    rows.append({
        "slug": "fire_sim",
        "name": "fire sim",
        "family": "effect",
        "code_ref": "scripts/vfx/fire_sim_job.py:run",
        "params_schema": {"type": "object", "additionalProperties": False, "required": ["camera", "emitters"],
                          "properties": {key: {"type": kind} for key, kind in FIRE_SIM_PARAMS.items()}},
        "params_defaults": {},
    })
    for name in recipes.RECIPES:
        slug = name if name not in effect_slugs else f"recipe_{name}"
        rows.append({
            "slug": slug,
            "name": name.replace("_", " "),
            "family": "recipe",
            "code_ref": f"scripts/style/recipes.py:{name}",
            "params_schema": _schema({}),
            "params_defaults": {},
        })
    return rows


def rows_to_insert(existing_slugs: list[str], rows: list[dict] | None = None) -> list[dict]:
    """Presets the caller does not already have. A second call with the new slugs inserts nothing."""
    have = set(existing_slugs)
    return [row for row in (rows if rows is not None else catalog_rows()) if row["slug"] not in have]


def main() -> None:
    parser = argparse.ArgumentParser(description="Check or write the effect catalog. $0.")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    rows = catalog_rows()
    if args.write:
        with open(CATALOG_PATH, "w", encoding="utf-8") as handle:
            json.dump(rows, handle, indent=2)
            handle.write("\n")
        print(f"wrote {len(rows)} rows to {CATALOG_PATH}")
    if args.check or not args.write:
        with open(CATALOG_PATH, encoding="utf-8") as handle:
            stored = json.load(handle)
        if stored != rows:
            raise SystemExit("effect_catalog.json does not match EFFECTS and RECIPES; run --write")
        slugs = [row["slug"] for row in rows]
        if len(slugs) != len(set(slugs)):
            raise SystemExit("catalog slugs are not unique")
        if any(row["params_defaults"] != {} for row in rows):
            raise SystemExit("catalog defaults must stay empty")
        again = rows_to_insert(slugs, rows)
        if again:
            raise SystemExit("sync is not idempotent")
        print(f"effect catalog matches the code ({len(rows)} rows)")


if __name__ == "__main__":
    main()
