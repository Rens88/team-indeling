from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Mapping

from .models import TEAM_COLORS, Player, load_players_csv


PLACEHOLDERS = {
    "__TEAM_GENERATION_JS__",
    "__DEFAULT_PLAYERS_JSON__",
    "__TEAM_COLORS_JSON__",
    "__CANGEROES_LOGO_DATA_URI__",
}

TEAM_GENERATION_JS = Path(__file__).with_name("team_generation.js")


def build_app(
    players_csv: Path,
    template_path: Path,
    logo_path: Path,
    output_path: Path,
) -> list[Player]:
    players = load_players_csv(players_csv)
    html = render_app(
        template=template_path.read_text(encoding="utf-8"),
        players=players,
        logo_data_uri=image_data_uri(logo_path),
        team_colors=TEAM_COLORS,
        team_generation_js=TEAM_GENERATION_JS.read_text(encoding="utf-8"),
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()
    output_path.write_text(html, encoding="utf-8", newline="\n")
    return players


def render_app(
    template: str,
    players: list[Player],
    logo_data_uri: str,
    team_colors: Mapping[str, str],
    team_generation_js: str | None = None,
) -> str:
    replacements = {
        "__TEAM_GENERATION_JS__": team_generation_js if team_generation_js is not None else TEAM_GENERATION_JS.read_text(encoding="utf-8"),
        "__DEFAULT_PLAYERS_JSON__": json.dumps(
            [player.to_app_dict() for player in players],
            ensure_ascii=False,
            indent=6,
        ),
        "__TEAM_COLORS_JSON__": json.dumps(team_colors, ensure_ascii=False, indent=6),
        "__CANGEROES_LOGO_DATA_URI__": logo_data_uri,
    }

    missing = [placeholder for placeholder in PLACEHOLDERS if placeholder not in template]
    if missing:
        joined = ", ".join(sorted(missing))
        raise ValueError(f"template is missing placeholder(s): {joined}")

    rendered = template
    for placeholder, value in replacements.items():
        rendered = rendered.replace(placeholder, value)

    unresolved = [placeholder for placeholder in PLACEHOLDERS if placeholder in rendered]
    if unresolved:
        joined = ", ".join(sorted(unresolved))
        raise ValueError(f"rendered HTML still contains placeholder(s): {joined}")

    return rendered


def image_data_uri(path: Path) -> str:
    mime_type = _mime_type(path)
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def _mime_type(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".png":
        return "image/png"
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix == ".webp":
        return "image/webp"
    raise ValueError(f"unsupported image type: {path}")
