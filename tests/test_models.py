from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from src.models import PlayerDataError, load_players_csv


class LoadPlayersCsvTests(unittest.TestCase):
    def test_loads_current_roster_headers(self) -> None:
        csv_path = self._write_csv(
            "Team,Name,Position,Skill,# practices\n"
            "MSE-2,Quinten Deckers,PG,10,2\n"
            "NEW,Christos,SG,7,1.5\n"
        )

        players = load_players_csv(csv_path)

        self.assertEqual(len(players), 2)
        self.assertEqual(players[0].to_app_dict()["currentTeam"], "MSE-2")
        self.assertEqual(players[0].to_app_dict()["practices"], 2)
        self.assertEqual(players[1].to_app_dict()["practices"], 1.5)

    def test_loads_agents_headers(self) -> None:
        csv_path = self._write_csv(
            "current_team,name,position,skill,practices\n"
            "MSE-3,Niels Mikx,SG,8,1\n"
        )

        player = load_players_csv(csv_path)[0]

        self.assertEqual(
            player.to_app_dict(),
            {
                "id": 1,
                "currentTeam": "MSE-3",
                "name": "Niels Mikx",
                "position": "SG",
                "skill": 8,
                "practices": 1,
            },
        )

    def test_rejects_invalid_values(self) -> None:
        csv_path = self._write_csv(
            "current_team,name,position,skill,practices\n"
            "MSE-3,Niels,QB,11,3\n"
        )

        with self.assertRaises(PlayerDataError) as raised:
            load_players_csv(csv_path)

        self.assertIn("invalid position", str(raised.exception))

    def _write_csv(self, content: str) -> Path:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / "players.csv"
        path.write_text(content, encoding="utf-8", newline="\n")
        return path


if __name__ == "__main__":
    unittest.main()
