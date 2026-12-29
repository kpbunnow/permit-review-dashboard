"""Build an unsent Outlook message from plain text and known public links.

There is no send operation, client-selected filename, HTML input or attachment.
The dashboard build embeds this same link directory for offline previews.
"""
from email import policy
from email.message import EmailMessage
import html
import os
from pathlib import Path
import re
import tempfile
import threading
import time


_PRESERVATION = "https://www.cityofmadison.com/dpced/planning/documents/historic-preservation/"
LINKS = {
    "coa": ("How to Apply for a Certificate of Approval (COA)",
            "https://www.cityofmadison.com/dpced/planning/historic-preservation"),
    "landmark": ("Secretary of the Interior's Standards for Rehabilitation (PDF)", _PRESERVATION + "SOI.pdf"),
    "district": ("Historic District Standards (PDF)", _PRESERVATION + "Historic%20Districts%20Standards.pdf"),
    "design": ("Illustrated Design Standards (PDF)", _PRESERVATION + "2025_MadisonWI_DesignGuideline_r.pdf"),
    "payment": ("Pay online", "https://elam.cityofmadison.com/CitizenAccess/Default.aspx"),
    "booking": ("Book Permit Counter Appointment", "https://login.nowaitinside.com/booking/p880LWaKWiWXvKcTwrx1jf9B"),
}
MAX_BYTES = 128 * 1024
LIFETIME = 15 * 60
_ADDRESS = re.compile(r"[A-Za-z0-9_+'-]+(?:\.[A-Za-z0-9_+'-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?"
                      r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+")
# What the dashboard could not fill in: staff do, in Outlook (7.75).
_FIELDS = re.compile(r"\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER|ENTER [A-Z ]+)\]", re.I)


def _render(text):
    from project_email_links import PROJECT_LINKS
    plain, rich = [], []
    for line in text.split("\n"):
        match = re.fullmatch(r"\{(\w+)\}", line.strip())
        key = match[1] if match else ""
        if key in LINKS or key in PROJECT_LINKS:
            label, url = LINKS.get(key) or PROJECT_LINKS[key]
            plain.append(label + "\n" + url)
            rich.append('<a href="%s">%s</a>' % (html.escape(url, quote=True), html.escape(label)))
        else:
            if "{" in line or "}" in line:
                raise ValueError("unknown field code")
            plain.append(line)
            value = _FIELDS.sub(lambda m: '<span style="background:yellow">%s</span>' % m[0], html.escape(line))
            rich.append("<strong>%s</strong>" % value if line.endswith(":") else value)
    return "\n".join(plain), '<html><body style="font:11pt Calibri,Arial,sans-serif">%s</body></html>' % "<br>\n".join(rich)


def message_bytes(data):
    if not isinstance(data, dict) or set(data) != {"to", "cc", "bcc", "subject", "body"}:
        raise ValueError("invalid draft")
    subject, body = data["subject"], data["body"]
    if (not isinstance(subject, str) or not subject.strip() or len(subject) > 255
            or re.search(r"[\x00-\x1f\x7f{}]", subject)
            or not isinstance(body, str) or len(body) > 30000 or re.search(r"[\x00-\x08\x0b-\x1f\x7f]", body)):
        raise ValueError("invalid text")
    msg = EmailMessage(policy=policy.SMTP)
    msg["X-Unsent"] = "1"
    seen = set()
    for field in ("To", "Cc", "Bcc"):
        group = data[field.lower()]
        if not isinstance(group, list):
            raise ValueError("invalid recipients")
        for address in group:
            if (not isinstance(address, str) or len(address) > 254 or not _ADDRESS.fullmatch(address)
                    or address.lower() in seen):
                raise ValueError("invalid recipient")
            seen.add(address.lower())
        if group:
            msg[field] = ", ".join(group)
    if not 1 <= len(seen) <= 50:
        raise ValueError("check recipients")
    msg["Subject"] = subject
    plain, rich = _render(body)
    msg.set_content(plain, charset="utf-8", cte="base64")
    msg.add_alternative(rich, subtype="html", charset="utf-8", cte="base64")
    return msg.as_bytes()


def _directory():
    root = os.environ.get("LOCALAPPDATA")
    if not root or not os.path.isabs(root):
        raise OSError("No user folder")
    return Path(root) / "PermitReviewDashboard" / "EmailDrafts"


def _remove(path):
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass  # A viewer may still have it open. Retry on next start/draft.


def cleanup():
    """Also recover from a dashboard exit before the deletion timer fires."""
    try:
        folder = _directory()
        if not folder.is_dir() or folder.is_symlink() or folder.is_junction():
            return
        for path in folder.glob("draft-*.eml"):
            if path.stat().st_mtime <= time.time() - LIFETIME:
                _remove(path)
    except OSError:
        pass


def open_draft(content):
    cleanup()
    folder = _directory()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    if folder.is_symlink() or folder.is_junction():
        raise OSError("Invalid folder")
    handle = tempfile.NamedTemporaryFile(dir=folder, prefix="draft-", suffix=".eml", delete=False)
    path = Path(handle.name)
    try:
        with handle:
            handle.write(content)
        os.startfile(str(path))
    except Exception:
        _remove(path)
        raise
    timer = threading.Timer(LIFETIME, _remove, args=(path,))
    timer.daemon = True
    timer.start()
