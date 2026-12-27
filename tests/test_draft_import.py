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

    def test_confirm_and_retry_over_http(self):
        from threading import Thread
        from demo import DemoHandler, DemoData
        from server import local_server

        class Handler(DemoHandler):
            backend = DemoData()

        root = Path(__file__).resolve().parents[1]
        with local_server(0, Handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                subprocess.run(["node", "tests/draft_preview.cjs", f"http://127.0.0.1:{server.server_port}"],
                               cwd=root, check=True, timeout=25)
            finally:
                server.shutdown()
                thread.join()
