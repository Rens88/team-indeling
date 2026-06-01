from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from src.html_generator import build_app


class BuildAppTests(unittest.TestCase):
    def test_builds_html_without_placeholders(self) -> None:
        root = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: _remove_tree(root))

        players = root / "players.csv"
        players.write_text(
            "current_team,name,position,skill,practices\n"
            "MSE-2,Quinten Deckers,PG,10,2\n",
            encoding="utf-8",
            newline="\n",
        )

        template = root / "template.html"
        template.write_text(
            "<script>"
            "__TEAM_GENERATION_JS__"
            "const DEFAULT_PLAYERS = __DEFAULT_PLAYERS_JSON__;"
            "const TEAM_COLORS = __TEAM_COLORS_JSON__;"
            "</script>"
            '<img src="__CANGEROES_LOGO_DATA_URI__">',
            encoding="utf-8",
        )

        logo = root / "logo.png"
        logo.write_bytes(b"fake-png")
        output = root / "build" / "team_balancer.html"
        output.parent.mkdir(parents=True)
        output.write_text("stale output that must be removed", encoding="utf-8")

        built_players = build_app(players, template, logo, output)

        html = output.read_text(encoding="utf-8")
        self.assertEqual(len(built_players), 1)
        self.assertIn('"name": "Quinten Deckers"', html)
        self.assertIn("data:image/png;base64,", html)
        self.assertNotIn("__DEFAULT_PLAYERS_JSON__", html)
        self.assertNotIn("__TEAM_COLORS_JSON__", html)
        self.assertNotIn("__CANGEROES_LOGO_DATA_URI__", html)
        self.assertNotIn("__TEAM_GENERATION_JS__", html)
        self.assertNotIn("stale output", html)


def _remove_tree(path: Path) -> None:
    for child in sorted(path.rglob("*"), reverse=True):
        if child.is_file():
            child.unlink()
        else:
            child.rmdir()
    path.rmdir()


if __name__ == "__main__":
    unittest.main()
