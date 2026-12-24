import errno
import unittest
from unittest.mock import patch

from demo import DemoHandler
from server import Handler, launch_local


@patch.dict("os.environ", {}, clear=True)
@patch("webbrowser.open")
@patch("server.local_server")
class LocalLaunchTests(unittest.TestCase):
    def test_defaults(self, bind, browser):
        for mode, handler, port in (("demo", DemoHandler, 8011), ("live", Handler, 8012)):
            launch_local(mode, handler)
            bind.assert_called_with(port, handler)
            browser.assert_called_with(f"http://127.0.0.1:{port}/profile.html")

    def test_custom_ports(self, bind, browser):
        with patch.dict("os.environ", EMPOWERFIT_DEMO_PORT="54321", EMPOWERFIT_LIVE_PORT="54322"):
            launch_local("demo", DemoHandler)
            bind.assert_called_with(54321, DemoHandler)
            launch_local("live", Handler)
            bind.assert_called_with(54322, Handler)

    def test_invalid_or_shared_port(self, bind, browser):
        for value in ("", "abc", "0", "-1", "65536", "8012"):
            with self.subTest(value=value), patch.dict("os.environ", EMPOWERFIT_DEMO_PORT=value):
                with self.assertRaisesRegex(SystemExit, "EMPOWERFIT_DEMO_PORT"):
                    launch_local("demo", DemoHandler)
        bind.assert_not_called()
        browser.assert_not_called()

    def test_busy_port_never_falls_back(self, bind, browser):
        bind.side_effect = OSError(errno.EADDRINUSE, "busy")
        with self.assertRaisesRegex(SystemExit, "8011.*already in use"):
            launch_local("demo", DemoHandler)
        bind.assert_called_once_with(8011, DemoHandler)
        browser.assert_not_called()
