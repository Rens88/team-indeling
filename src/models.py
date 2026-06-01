from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping


POSITIONS = ("PG", "SG", "SF", "PF", "C")
SKILL_LEVELS = tuple(range(1, 11))
PRACTICE_LEVELS = (1.0, 1.5, 2.0)

TEAM_COLORS = {
    "MSE-1": "#111111",
    "MSE-2": "#d97706",
    "MSE-3": "#2563eb",
    "MSE-4": "#16a34a",
    "MSE-5": "#dc2626",
    "NEW": "#7c3aed",
    "OTHER": "#475569",
}

HEADER_ALIASES = {
    "current_team": ("current_team", "currentTeam", "current team", "team", "previous team"),
    "name": ("name",),
    "position": ("position",),
    "skill": ("skill",),
    "practices": ("practices", "# practices", "practice", "weekly practices"),
}


class PlayerDataError(ValueError):
    """Raised when roster CSV data cannot be converted into app players."""


@dataclass(frozen=True)
class Player:
    id: int
    current_team: str
    name: str
    position: str
    skill: int
    practices: float

    def to_app_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "currentTeam": self.current_team,
            "name": self.name,
            "position": self.position,
            "skill": self.skill,
            "practices": _json_number(self.practices),
        }


def load_players_csv(path: Path) -> list[Player]:
    with path.open(newline="", encoding="utf-8-sig") as csv_file:
        reader = csv.DictReader(csv_file)
        headers = _resolve_headers(reader.fieldnames)
        players: list[Player] = []
        errors: list[str] = []

        for row_number, row in enumerate(reader, start=2):
            if not _has_content(row):
                continue

            try:
                players.append(_parse_player(row, headers, row_number, len(players) + 1))
            except PlayerDataError as error:
                errors.append(str(error))

    if errors:
        raise PlayerDataError("\n".join(errors))
    if not players:
        raise PlayerDataError(f"{path}: no players found")

    return players


def _resolve_headers(fieldnames: list[str] | None) -> dict[str, str]:
    if not fieldnames:
        raise PlayerDataError("CSV is missing a header row")

    normalized_headers = {_normalize_header(header): header for header in fieldnames}
    resolved: dict[str, str] = {}

    for target, aliases in HEADER_ALIASES.items():
        for alias in aliases:
            header = normalized_headers.get(_normalize_header(alias))
            if header:
                resolved[target] = header
                break

        if target not in resolved:
            expected = ", ".join(aliases)
            raise PlayerDataError(f"CSV is missing required column for {target}: {expected}")

    return resolved


def _normalize_header(header: str) -> str:
    return "".join(char for char in header.strip().lower() if char.isalnum())


def _has_content(row: Mapping[str | None, Any]) -> bool:
    return any(_clean_cell(value) for value in row.values())


def _parse_player(
    row: Mapping[str | None, Any],
    headers: Mapping[str, str],
    row_number: int,
    player_id: int,
) -> Player:
    current_team = _required(row, headers, "current_team", row_number).upper()
    name = _required(row, headers, "name", row_number)
    position = _parse_position(_required(row, headers, "position", row_number), row_number)
    skill = _parse_skill(_required(row, headers, "skill", row_number), row_number)
    practices = _parse_practices(_required(row, headers, "practices", row_number), row_number)

    return Player(
        id=player_id,
        current_team=current_team,
        name=name,
        position=position,
        skill=skill,
        practices=practices,
    )


def _required(
    row: Mapping[str | None, Any],
    headers: Mapping[str, str],
    target: str,
    row_number: int,
) -> str:
    value = _clean_cell(row.get(headers[target]))
    if not value:
        raise PlayerDataError(f"row {row_number}: missing {target}")
    return value


def _clean_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return " ".join(str(item).strip() for item in value if str(item).strip())
    return str(value).strip()


def _parse_position(value: str, row_number: int) -> str:
    position = value.upper()
    if position not in POSITIONS:
        expected = ", ".join(POSITIONS)
        raise PlayerDataError(f"row {row_number}: invalid position {value!r}; expected {expected}")
    return position


def _parse_skill(value: str, row_number: int) -> int:
    try:
        parsed = float(value)
    except ValueError as error:
        raise PlayerDataError(f"row {row_number}: invalid skill {value!r}") from error

    if not parsed.is_integer():
        raise PlayerDataError(f"row {row_number}: skill must be a whole number from 1 to 10")

    skill = int(parsed)
    if skill not in SKILL_LEVELS:
        raise PlayerDataError(f"row {row_number}: skill must be from 1 to 10")
    return skill


def _parse_practices(value: str, row_number: int) -> float:
    try:
        practices = float(value)
    except ValueError as error:
        raise PlayerDataError(f"row {row_number}: invalid practices {value!r}") from error

    if practices not in PRACTICE_LEVELS:
        raise PlayerDataError(f"row {row_number}: practices must be 1, 1.5, or 2")
    return practices


def _json_number(value: float) -> int | float:
    if value.is_integer():
        return int(value)
    return value
