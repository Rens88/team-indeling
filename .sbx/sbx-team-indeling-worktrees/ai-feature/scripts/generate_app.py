#!/usr/bin/env python3
from __future__ import annotations

import argparse
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.html_generator import build_app  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate the standalone team balancer HTML.")
    parser.add_argument("--players", type=Path, default=ROOT / "data" / "players.csv")
    parser.add_argument(
        "--template",
        type=Path,
        default=ROOT / "src" / "templates" / "app_template.html",
    )
    parser.add_argument(
        "--logo",
        type=Path,
        default=ROOT / "src" / "assets" / "cangeroes_logo.png",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "build" / "team_balancer.html",
    )
    args = parser.parse_args()

    try:
        players = build_app(
            players_csv=args.players,
            template_path=args.template,
            logo_path=args.logo,
            output_path=args.output,
        )
    except Exception as error:
        print(f"generate_app.py: {error}", file=sys.stderr)
        return 1

    print(f"Generated {args.output} with {len(players)} players")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
