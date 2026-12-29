"""Synthetic messages only. No application launch or network access."""
import no_city; no_city.on()  # no test may reach a city server
from email import policy
from email.parser import BytesParser
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest import mock

import email_drafts as drafts


def sample(**changes):
    data = dict(to=["a@example.org"], cc=["b@example.org"], bcc=["c@example.org"],
                subject="Résumé — Example", body="Line\n{coa}\nMeet at 2")
    return dict(data, **changes)


class DraftTests(unittest.TestCase):
    def test_full_long_message_with_public_links_only(self):
        body = "Résumé & <img src=x>\n" * 500 + "\n".join("{%s}" % key for key in drafts.LINKS) + "\nEnd."
        text = drafts.message_bytes(sample(body=body))
        self.assertNotIn(b"\n", text.replace(b"\r\n", b""))
        msg = BytesParser(policy=policy.default).parsebytes(text)
        self.assertEqual(msg["X-Unsent"], "1")
        self.assertIsNone(msg["From"])
        self.assertEqual(msg["Subject"], sample()["subject"])
        for header in ("to", "cc", "bcc"):
            self.assertEqual(msg[header], sample()[header][0])
        self.assertEqual(list(msg.iter_attachments()), [])
        rich = msg.get_body(("html",)).get_content()
        plain = msg.get_body(("plain",)).get_content()
        self.assertIn("Résumé &amp; &lt;img", rich)
        self.assertNotIn("<img", rich)
        self.assertIn("End.", rich)
        self.assertIn("End.", plain)
        self.assertEqual(rich.count("<a "), len(drafts.LINKS))
        for label, url in drafts.LINKS.values():
            self.assertIn(url, plain)
            self.assertIn(label, plain)
            self.assertIn('href="%s"' % url, rich)
        self.assertNotIn("c@example.org", rich + plain)

    def test_invalid_or_ambiguous_drafts_are_refused(self):
        for change in (dict(to="a@example.org"), dict(cc=["A@example.org"]), dict(subject="\rbcc: x"),
                       dict(to=["a@example.org,other@example.org"]), dict(cc=["x@x.com\r\nBcc:"]),
                       dict(to=[], cc=[], bcc=[]), dict(subject=""), dict(path="file"),
                       dict(body="{pay}"), dict(subject="{pay}"), dict(body="\x00"),
                       dict(body="{coa} inline"), dict(body="X" * 30001)):
            with self.subTest(change=list(change)), self.assertRaises(ValueError):
                drafts.message_bytes(sample(**change))

    def test_a_missing_field_is_highlighted_for_staff_to_fill_in(self):
        """7.75: the draft opens at once, so what is missing must be seen in it."""
        msg = BytesParser(policy=policy.default).parsebytes(drafts.message_bytes(
            sample(subject="Permit [ENTER ISSUE DATE]", body="Owed <now>: [BALANCE]\nNotes: [ENTER LAST INSPECTION NOTES]\n[a remark]")))
        rich = msg.get_body(("html",)).get_content()
        self.assertEqual(msg["Subject"], "Permit [ENTER ISSUE DATE]")
        mark = '<span style="background:yellow">%s</span>'
        self.assertIn("Owed &lt;now&gt;: " + mark % "[BALANCE]", rich)
        self.assertIn("Notes: " + mark % "[ENTER LAST INSPECTION NOTES]", rich)
        self.assertEqual(rich.count("<span"), 2)
        self.assertIn("Owed <now>: [BALANCE]", msg.get_body(("plain",)).get_content())

    def test_open_uses_owned_file_and_cleans_up_on_failure_or_expiry(self):
        with (tempfile.TemporaryDirectory() as tmp, mock.patch.object(drafts, "_directory", return_value=Path(tmp)),
              mock.patch.object(drafts.os, "startfile", create=True) as launch, mock.patch.object(drafts.threading, "Timer") as timer):
            data = drafts.message_bytes(sample())
            drafts.open_draft(data)
            path = Path(launch.call_args.args[0])
            self.assertEqual(path.parent, Path(tmp))
            self.assertEqual(path.suffix, ".eml")
            self.assertEqual(path.read_bytes(), data)
            timer.return_value.start.assert_called_once()
            drafts.cleanup()
            self.assertTrue(path.exists())
            timer.call_args.args[1](path)
            self.assertFalse(path.exists())
            launch.side_effect = OSError("no handler")
            with self.assertRaises(OSError):
                drafts.open_draft(data)
            self.assertEqual(list(Path(tmp).iterdir()), [])
            old = time.time() - drafts.LIFETIME - 10
            keep = path.with_name("saved.eml")
            for item in (path, keep):
                item.write_bytes(data)
                os.utime(item, (old, old))
            drafts.cleanup()
            self.assertFalse(path.exists())
            self.assertTrue(keep.exists())
