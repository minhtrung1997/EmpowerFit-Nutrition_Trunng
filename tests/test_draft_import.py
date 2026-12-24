import json
from pathlib import Path
import shutil
import subprocess
import unittest

from empowerfit_mcp.student_api import PROFILE, fields, text, validate_plan


@unittest.skipUnless(shutil.which("node"), "Node.js required for Planner JS tests")
class DraftImportTests(unittest.TestCase):
    def test_local_preview_matches_student_api(self):
        root = Path(__file__).resolve().parents[1]
        previews = json.loads(subprocess.check_output(["node", "tests/draft_import.cjs"], cwd=root))
        for preview in previews:
            profile = fields(preview["profile"], {"name": text(120)}, PROFILE)
            self.assertEqual(profile["name"], preview["profile"]["name"])
            plan = validate_plan(preview["plan"].copy())
            self.assertEqual(plan["items"], preview["plan"]["items"])

    def test_choose_compare_cancel_and_switch_accounts(self):
        root = Path(__file__).resolve().parents[1]
        subprocess.run(["node", "tests/draft_preview.cjs"], cwd=root, check=True)
