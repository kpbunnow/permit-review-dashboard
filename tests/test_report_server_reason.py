"""The report server's own explanation of a failure (5.29).

SSRS puts the real reason for an HTTP error in the error page it returns
("An error has occurred during report processing. (rsProcessingAborted)");
the .NET exception PowerShell raises only says "(500) Internal Server
Error". In November 2026 the Historic report failed this way and the
dashboard could only say "HTTP 500".

The parsing tests run everywhere. The last class runs the REAL PowerShell
fetch script against a local server, so it only runs where Windows
PowerShell exists: the Windows CI runner and city machines. It never
contacts a real report server.
"""

import no_city; no_city.on()  # no test may reach a city server
import base64
import http.server
import os
import shutil
import subprocess
import sys
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import serve_dashboard as sd  # noqa: E402

# What the report server sent in November 2026 (structure as observed; no
# report data in it, as there never is in an error page).
SSRS_500_PAGE = (
    b'<html><head><title>Report Server Error</title><style>body{}</style></head><body>'
    b'<h1>Report Server Error</h1><ul><li>An error has occurred during report processing. '
    b'(rsProcessingAborted) <a href="https://go.microsoft.com/fwlink/?LinkId=20476&amp;EvtID=rsProcessingAborted">'
    b'Get Online Help</a><ul><li>Query execution failed for dataset &#39;ActiveReviewPermits&#39;. '
    b'(rsErrorExecutingCommand) <a href="https://go.microsoft.com/fwlink/?LinkId=20476">Get Online Help</a></li>'
    b'<li>For more information about this error navigate to the report server on the local server machine, '
    b'or enable remote errors</li></ul></li></ul><hr/><span>Power BI Report Server</span></body></html>')
REASON = ("An error has occurred during report processing. (rsProcessingAborted) "
          "Query execution failed for dataset 'ActiveReviewPermits'. (rsErrorExecutingCommand)")


def _completed(stdout):
    return subprocess.CompletedProcess(args=["powershell.exe"], returncode=0,
                                       stdout=stdout.encode("utf-8"), stderr=b"")


class ReasonFromPageTests(unittest.TestCase):

    def test_the_november_2026_page(self):
        self.assertEqual(sd.report_server_reason(SSRS_500_PAGE), REASON)

    def test_the_page_as_windows_powershell_5_1_hands_it_over(self):
        # Exactly what the Windows CI runner got from ErrorDetails.Message:
        # tags removed, no line breaks, the title and a style rule glued on.
        flat = ("Report Server Errorbody{}Report Server ErrorAn error has occurred during report "
                "processing. (rsProcessingAborted) Get Online HelpQuery execution failed for dataset "
                "'ActiveReviewPermits'. (rsErrorExecutingCommand) Get Online HelpFor more information "
                "about this error navigate to the report server on the local server machine, or enable "
                "remote errorsPower BI Report Server")
        self.assertEqual(sd.report_server_reason(flat.encode("utf-8")), REASON)

    def test_a_page_without_ssrs_codes_gives_its_first_meaningful_line(self):
        page = b"<html><body><h1>Service Unavailable</h1><p>The service is temporarily unavailable.</p></body></html>"
        self.assertEqual(sd.report_server_reason(page), "Service Unavailable")

    def test_empty_and_unreadable_pages_give_nothing(self):
        self.assertEqual(sd.report_server_reason(b""), "")
        self.assertEqual(sd.report_server_reason(b"<html><body></body></html>"), "")

    def test_utf16_pages_are_read(self):
        self.assertEqual(sd.report_server_reason(SSRS_500_PAGE.decode("utf-8").encode("utf-16")), REASON)

    def test_the_reason_is_capped(self):
        page = ("<li>" + "x" * 2000 + " (rsLong)</li>").encode("utf-8")
        reason = sd.report_server_reason(page)
        self.assertLessEqual(len(reason), sd.report_scripts.REASON_MAX_CHARS)
        self.assertTrue(reason.endswith("..."))


class ErrorMessageTests(unittest.TestCase):
    """The ERR line PowerShell writes, with and without the page after it."""

    def fetch(self, stdout):
        with mock.patch.object(sd.subprocess, "run", return_value=_completed(stdout)):
            with self.assertRaises(sd.SSRSError) as cm:
                sd._run_powershell_fetch(sd.HISTORIC_URL)
        return cm.exception

    def test_the_reason_comes_first_then_the_rest_as_before(self):
        body = base64.b64encode(SSRS_500_PAGE).decode("ascii")
        exc = self.fetch("ERR:500:The remote server returned an error: (500) Internal Server Error.\nBODY64:" + body)
        self.assertEqual(exc.http_code, 500)
        first = exc.message.split("\n", 1)[0]
        self.assertEqual(first, "Report server: " + REASON)
        self.assertIn("The report server returned HTTP 500.", exc.message)
        self.assertIn("Message: The remote server returned an error: (500) Internal Server Error.", exc.message)
        self.assertNotIn("BODY64", exc.message)
        self.assertIn(sd.HISTORIC_URL, exc.message)

    def test_without_a_page_the_message_is_unchanged(self):
        exc = self.fetch("ERR:404:Not Found")
        self.assertTrue(exc.message.startswith("The report server returned HTTP 404."))

    def test_a_garbled_page_never_hides_the_error(self):
        exc = self.fetch("ERR:500:boom\nBODY64:!!!not base64!!!")
        self.assertEqual(exc.http_code, 500)
        self.assertTrue(exc.message.startswith("The report server returned HTTP 500."))
        self.assertIn("Message: boom", exc.message)

    def test_messages_with_colons_still_parse(self):
        body = base64.b64encode(b"<li>Bad thing: really bad (rsX)</li>").decode("ascii")
        exc = self.fetch("ERR:500:a:b:c\nBODY64:" + body)
        self.assertIn("Message: a:b:c", exc.message)
        self.assertTrue(exc.message.startswith("Report server: Bad thing: really bad (rsX)"))

    def test_the_log_line_carries_the_reason_and_diagnostics_never_do(self):
        # The server logs the first line of an error; diagnostics use fixed text.
        body = base64.b64encode(SSRS_500_PAGE).decode("ascii")
        with mock.patch.object(sd.subprocess, "run",
                               return_value=_completed("ERR:500:x\nBODY64:" + body)):
            status, message = sd._diagnostic_historic()
        self.assertEqual(status, "fail")
        self.assertNotIn("rsProcessingAborted", message)


class _Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/fail"):
            body = SSRS_500_PAGE
            self.send_response(500)
        else:
            body = b'<Report xmlns="Permit_Active_Workflow"/>'
            self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@unittest.skipUnless(sys.platform == "win32" and shutil.which("powershell.exe"),
                     "needs Windows PowerShell (runs on the Windows CI runner)")
class RealPowerShellTests(unittest.TestCase):
    """The actual fetch script, against a local server pretending to be SSRS."""

    @classmethod
    def setUpClass(cls):
        cls.server = http.server.HTTPServer(("127.0.0.1", 0), _Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = "http://127.0.0.1:%d" % cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_success_is_unchanged(self):
        data = sd._run_powershell_fetch(self.base + "/ok")
        self.assertEqual(data, b'<Report xmlns="Permit_Active_Workflow"/>')

    def test_a_500_carries_the_report_servers_reason(self):
        with self.assertRaises(sd.SSRSError) as cm:
            sd._run_powershell_fetch(self.base + "/fail")
        self.assertEqual(cm.exception.http_code, 500)
        # The whole message on failure, so a CI run shows what PowerShell gave.
        self.assertEqual(cm.exception.message.split("\n", 1)[0], "Report server: " + REASON,
                         cm.exception.message)


if __name__ == "__main__":
    unittest.main()
