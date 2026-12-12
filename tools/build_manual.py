"""Build the staff user manual as ONE self-contained, searchable HTML file.

    python tools/build_manual.py            # -> dist/Permit_Dashboard_User_Manual.html
    python tools/build_manual.py --out FILE
    python tools/build_manual.py --check    # only check the source (CI test)

The source is docs/manual/manual.md (a small Markdown subset, below) and the
screenshots in docs/manual/images/, taken from SYNTHETIC data by
tools/manual/capture.cjs. The output embeds every image, so it can be emailed,
put on a shared drive or opened from a desktop with no network and nothing
else beside it. Standard library only, like every other tool here.

Markdown subset: "# " title (once), "## " chapter, "### " section, paragraphs,
"- " and "1. " lists, pipe tables, "> **Tip:**" / "**Note:**" /
"**Important:**" boxes, ![alt](images/x.png "caption"), [text](#anchor),
**bold**, *italic* and `code`.
"""

import argparse
import base64
import html
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "docs", "manual", "manual.md")
IMAGES = os.path.join(ROOT, "docs", "manual", "images")
DEFAULT_OUT = os.path.join(ROOT, "dist", "Permit_Dashboard_User_Manual.html")

IMAGE_RE = re.compile(r'^!\[([^\]]*)\]\((images/[A-Za-z0-9_.-]+\.png)(?:\s+"([^"]*)")?\)$')
LINK_RE = re.compile(r"\[([^\]]+)\]\((#[a-z0-9-]+)\)")


def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "section"


def inline(text):
    """Escape, then apply links, code, bold and italic."""
    out = html.escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", out)
    out = re.sub(r"(?<![*\w])\*([^*\s][^*]*)\*(?!\w)", r"<em>\1</em>", out)
    out = LINK_RE.sub(lambda m: '<a href="%s">%s</a>' % (m.group(2), m.group(1)), out)
    return out


def parse(text):
    """Return (title, intro_html, chapters, problems, images_used).

    chapters: list of {id, title, html, sections: [{id, title}]}.
    """
    lines = text.splitlines()
    title, intro, chapters = None, [], []
    problems, used, ids = [], [], {"top", "contents", "main-content"}
    cur = intro
    i = 0

    def unique(base):
        n, cand = 2, base
        while cand in ids:
            cand = "%s-%d" % (base, n)
            n += 1
        ids.add(cand)
        return cand

    while i < len(lines):
        line = lines[i].rstrip()
        if not line:
            i += 1
            continue
        if line.startswith("# "):
            if title is not None:
                problems.append("more than one '# ' title")
            title = line[2:].strip()
            i += 1
            continue
        if line.startswith("## "):
            t = line[3:].strip()
            ch = {"id": unique(slug(t)), "title": t, "html": [], "sections": []}
            chapters.append(ch)
            cur = ch["html"]
            i += 1
            continue
        if line.startswith("### "):
            t = line[4:].strip()
            if not chapters:
                problems.append("section before any chapter: %s" % t)
                i += 1
                continue
            sid = unique(slug(t))
            chapters[-1]["sections"].append({"id": sid, "title": t})
            cur.append('<h3 id="%s">%s</h3>' % (sid, inline(t)))
            i += 1
            continue
        m = IMAGE_RE.match(line)
        if m:
            alt, src, cap = m.group(1), m.group(2), m.group(3) or ""
            path = os.path.join(IMAGES, os.path.basename(src))
            if not os.path.isfile(path):
                problems.append("missing image: %s" % src)
            else:
                used.append(os.path.basename(src))
            cur.append(("IMG", alt, os.path.basename(src), cap))
            i += 1
            continue
        if line.startswith(">"):
            block = []
            while i < len(lines) and lines[i].startswith(">"):
                block.append(lines[i][1:].strip())
                i += 1
            body = " ".join(block)
            kind = "note"
            mk = re.match(r"\*\*(Tip|Note|Important):\*\*\s*", body)
            if mk:
                kind = mk.group(1).lower()
            cur.append('<div class="box box-%s">%s</div>' % (kind, inline(body)))
            continue
        if line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            if len(rows) < 2 or not all(re.match(r"^:?-+:?$", c) for c in rows[1]):
                problems.append("table without a header separator near: %s" % rows[0])
                continue
            head = "".join("<th>%s</th>" % inline(c) for c in rows[0])
            body = "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % inline(c) for c in r) for r in rows[2:])
            cur.append('<div class="tbl"><table><thead><tr>%s</tr></thead><tbody>%s</tbody></table></div>' % (head, body))
            continue
        if re.match(r"^(- |\d+\. )", line):
            ordered = not line.startswith("- ")
            items = []
            while i < len(lines) and lines[i].strip():
                ln = lines[i]
                if re.match(r"^(- |\d+\. )", ln):
                    items.append(re.sub(r"^(- |\d+\. )", "", ln).strip())
                elif ln.startswith("  ") and items:
                    items[-1] += " " + ln.strip()
                else:
                    break
                i += 1
            tag = "ol" if ordered else "ul"
            cur.append("<%s>%s</%s>" % (tag, "".join("<li>%s</li>" % inline(it) for it in items), tag))
            continue
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#|!\[|>|\||- |\d+\. )", lines[i]):
            para.append(lines[i].strip())
            i += 1
        if not para:
            # An unsupported heading or malformed image must fail the build,
            # not loop forever on a line no branch consumes.
            problems.append("unsupported Markdown on line %d" % (i + 1))
            i += 1
            continue
        cur.append("<p>%s</p>" % inline(" ".join(para)))

    if title is None:
        problems.append("no '# ' title")
    anchors = set(ids)
    for m in LINK_RE.finditer(text):
        if m.group(2)[1:] not in anchors:
            problems.append("link to a missing section: %s" % m.group(2))
    for name in sorted(os.listdir(IMAGES)) if os.path.isdir(IMAGES) else []:
        if name.endswith(".png") and name not in used:
            problems.append("image not used in the manual: %s" % name)
    return title, intro, chapters, problems, used


def render_blocks(blocks, embed):
    out = []
    for b in blocks:
        if isinstance(b, tuple):
            _, alt, name, cap = b
            src = "images/" + name
            if embed:
                with open(os.path.join(IMAGES, name), "rb") as fh:
                    src = "data:image/png;base64," + base64.b64encode(fh.read()).decode("ascii")
            out.append('<figure><button type="button" class="zoom" aria-label="Enlarge picture: %s">'
                       '<img src="%s" alt="%s" loading="lazy"></button>%s</figure>'
                       % (html.escape(alt), src, html.escape(alt),
                          "<figcaption>%s</figcaption>" % inline(cap) if cap else ""))
        else:
            out.append(b)
    return "\n".join(out)


def build(title, intro, chapters, version):
    toc = []
    for ch in chapters:
        subs = "".join('<li><a href="#%s" data-target="%s">%s</a></li>' % (s["id"], ch["id"], inline(s["title"]))
                       for s in ch["sections"])
        toc.append('<li><a href="#%s" data-target="%s">%s</a>%s</li>'
                   % (ch["id"], ch["id"], inline(ch["title"]), "<ul>%s</ul>" % subs if subs else ""))
    body = []
    for i, ch in enumerate(chapters):
        moves = []
        if i:
            prev = chapters[i - 1]
            moves.append('<a href="#%s">Previous: %s</a>' % (prev["id"], inline(prev["title"])))
        moves.append('<a href="#contents">Contents</a>')
        if i + 1 < len(chapters):
            nxt = chapters[i + 1]
            moves.append('<a href="#%s">Next: %s</a>' % (nxt["id"], inline(nxt["title"])))
        body.append('<section class="chapter" id="%s"><h2>%s</h2>\n%s\n'
                    '<nav class="chapter-nav" aria-label="Chapter navigation">%s</nav></section>'
                    % (ch["id"], inline(ch["title"]), render_blocks(ch["html"], True), "".join(moves)))
    return TEMPLATE % {
        "title": html.escape(title),
        "version": html.escape(version),
        "toc": "\n".join(toc),
        "intro": render_blocks(intro, True),
        "body": "\n".join(body),
        "print_contents": "".join('<li><a href="#%s">%s</a></li>' % (ch["id"], inline(ch["title"])) for ch in chapters),
        "script": SCRIPT,
    }


def dashboard_version():
    with open(os.path.join(ROOT, "serve_dashboard.py"), encoding="utf-8") as fh:
        m = re.search(r'^VERSION = "([^"]+)"', fh.read(), re.M)
    return m.group(1) if m else "?"


TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%(title)s</title>
<style>
:root { --bg:#f6f8fb; --panel:#fff; --ink:#1a2233; --muted:#5b6578; --line:#d9dee8; --accent:#4338ca;
  --accent-soft:#eef0ff; --mark:#ffe58a; --tip:#e7f6ee; --tip-bd:#2f9e66; --note:#eef3fb; --note-bd:#4a78c2;
  --imp:#fff4e5; --imp-bd:#d9480f; --code:#eef1f6; }
@media (prefers-color-scheme: dark) { :root { --bg:#0f141c; --panel:#171e2a; --ink:#e6eaf2; --muted:#9aa5b8;
  --line:#2c3646; --accent:#a5b4fc; --accent-soft:#232c45; --mark:#7a5d00; --tip:#13291f; --tip-bd:#3fb47a;
  --note:#152238; --note-bd:#6d98e0; --imp:#2e1f10; --imp-bd:#f08a4b; --code:#222b3a; } }
* { box-sizing:border-box; }
html { scroll-padding-top:16px; }
body { margin:0; overflow-wrap:break-word; background:var(--bg); color:var(--ink); font:16px/1.6 "Segoe UI", system-ui, -apple-system, sans-serif; }
a { color:var(--accent); }
.layout { display:grid; grid-template-columns:300px minmax(0,1fr); min-height:100vh; overflow-x:clip; }
.contents { position:sticky; top:0; height:100vh; overflow:auto; background:var(--panel); border-right:1px solid var(--line); padding:20px 16px; }
.contents h1 { font-size:17px; line-height:1.3; margin:0 0 4px; }
.contents .ver { color:var(--muted); font-size:13px; margin:0 0 14px; }
.manual-actions { margin:10px 0; }
.manual-actions button { font:inherit; padding:6px 10px; background:var(--panel); color:var(--accent); border:1px solid var(--line); border-radius:6px; cursor:pointer; }
.skip { position:absolute; left:12px; top:-100px; z-index:20; padding:8px; background:var(--panel); }
.skip:focus { top:8px; }
:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.chapter-nav { display:flex; flex-wrap:wrap; gap:12px 24px; border-top:1px solid var(--line); padding-top:12px; margin-top:24px; font-size:14px; }
.search label { display:block; font-weight:600; font-size:14px; margin-bottom:6px; }
.search input { width:100%%; font:inherit; padding:8px 10px; border:1px solid var(--line); border-radius:8px; background:var(--bg); color:var(--ink); }
.search input:focus { outline:2px solid var(--accent); outline-offset:1px; }
#searchStatus { font-size:13px; color:var(--muted); min-height:20px; margin:6px 0 10px; }
#clearSearch { font:inherit; font-size:13px; border:0; background:none; color:var(--accent); text-decoration:underline; cursor:pointer; padding:0; }
nav ul { list-style:none; margin:0; padding:0; }
.contents li a { display:block; padding:4px 8px; border-radius:6px; text-decoration:none; color:var(--ink); font-size:14px; }
.contents li a:hover, .contents li a.active { background:var(--accent-soft); color:var(--accent); }
.contents li ul a { padding-left:22px; font-size:13px; color:var(--muted); }
.contents li.hidden { display:none; }
main { padding:32px 48px 80px; max-width:1040px; }
.intro, .chapter { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:8px 32px 24px; margin-bottom:24px; }
.chapter.hidden { display:none; }
h2 { font-size:26px; margin:20px 0 8px; }
h3 { font-size:19px; margin:28px 0 6px; }
p, li { max-width:72ch; }
code { background:var(--code); border-radius:4px; padding:1px 5px; font-size:.92em; }
figure { margin:18px 0 22px; }
figure .zoom { display:block; padding:0; border:1px solid var(--line); border-radius:10px; overflow:hidden; background:none; cursor:zoom-in; max-width:100%%; }
figure img { display:block; max-width:100%%; height:auto; }
figcaption { color:var(--muted); font-size:14px; margin-top:6px; }
.tbl { overflow-x:auto; margin:14px 0 18px; }
table { border-collapse:collapse; width:100%%; font-size:15px; }
th, td { text-align:left; vertical-align:top; padding:8px 10px; border-bottom:1px solid var(--line); }
th { background:var(--bg); font-weight:600; }
.box { border-left:4px solid var(--note-bd); background:var(--note); padding:10px 14px; border-radius:6px; margin:16px 0; max-width:76ch; }
.box-tip { border-color:var(--tip-bd); background:var(--tip); }
.box-important { border-color:var(--imp-bd); background:var(--imp); }
mark { background:var(--mark); color:inherit; border-radius:2px; padding:0 1px; }
#noResults { display:none; }
.print-contents { display:none; }
.print-version { display:none; }
#lightbox { position:fixed; inset:0; background:rgba(10,14,22,.86); display:none; align-items:center; justify-content:center; padding:24px; z-index:10; cursor:zoom-out; }
#lightbox.open { display:flex; }
#lightbox img { max-width:100%%; max-height:100%%; border-radius:8px; background:#fff; }
#closePicture { position:absolute; right:16px; top:16px; padding:8px 12px; border-radius:6px; cursor:pointer; font:inherit; }
.top { position:fixed; right:18px; bottom:18px; background:var(--accent); color:var(--panel); border-radius:999px; padding:8px 14px; text-decoration:none; font-size:14px; }
@media (max-width: 860px) {
  .layout { grid-template-columns:1fr; }
  .contents { position:static; height:auto; border-right:0; border-bottom:1px solid var(--line); }
  .contents #toc { max-height:35vh; overflow:auto; }
  main { padding:16px; }
  .intro, .chapter { padding:4px 16px 16px; }
}
@media print {
  :root { --bg:#fff; --panel:#fff; --ink:#000; --muted:#333; --line:#999; --accent:#000;
    --accent-soft:#fff; --mark:#eee; --tip:#fff; --tip-bd:#555; --note:#fff; --note-bd:#555;
    --imp:#fff; --imp-bd:#555; --code:#eee; }
  nav, .top, .skip, #lightbox, #noResults { display:none !important; }
  .layout { display:block; }
  main { padding:0; max-width:none; }
  .chapter, .intro { border:0; padding:0; break-before:auto; }
  .chapter.hidden { display:block; }
  .print-version { display:block; }
  .print-contents { display:block; break-before:page; break-after:page; }
  h2, h3 { break-after:avoid; }
  tr { break-inside:avoid; }
  figure { break-inside:avoid; }
  figure .zoom { border-color:#999; }
  body { background:#fff; color:#000; font-size:12pt; }
}
</style>
</head>
<body>
<a class="skip" href="#main-content">Skip contents and read the guide</a>
<div class="layout">
<nav class="contents" id="contents" aria-label="Manual contents">
  <h1>%(title)s</h1>
  <p class="ver">For dashboard version %(version)s</p>
  <div class="search" role="search">
    <label for="q">Search the manual</label>
    <input id="q" type="search" placeholder="e.g. email, overdue, Historic" autocomplete="off">
    <div id="searchStatus" aria-live="polite"></div>
  </div>
  <p class="manual-actions"><button id="printManual" type="button">Print or save PDF</button></p>
  <ul id="toc">
%(toc)s
  </ul>
</nav>
<main id="main-content">
<section class="intro" id="top"><h2>%(title)s</h2>
<p class="print-version">For dashboard version %(version)s</p>
%(intro)s
</section>
<section class="print-contents"><h2>Contents</h2><ol>%(print_contents)s</ol></section>
<section class="chapter" id="noResults"><h2>No matches</h2><p>Nothing in the manual matches your search. Try a shorter or different word.</p></section>
%(body)s
</main>
</div>
<div id="lightbox" role="dialog" aria-modal="true" aria-label="Enlarged picture"><button id="closePicture" type="button">Close picture</button><img alt=""></div>
<a class="top" href="#contents">Contents</a>
<script>
%(script)s
</script>
</body>
</html>
"""

SCRIPT = r"""
(function(){
  var q = document.getElementById("q"), status = document.getElementById("searchStatus");
  var chapters = [].slice.call(document.querySelectorAll("main .chapter:not(#noResults)"));
  var noResults = document.getElementById("noResults");
  var tocItems = [].slice.call(document.querySelectorAll("#toc > li"));
  var originals = chapters.map(function(c){ return c.innerHTML; });
  var timer = null;

  function escapeRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function highlight(root, re){
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) { if (n.nodeValue.trim() && !/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) nodes.push(n); }
    var count = 0;
    nodes.forEach(function(node){
      var text = node.nodeValue; re.lastIndex = 0;
      if (!re.test(text)) return;
      re.lastIndex = 0;
      var frag = document.createDocumentFragment(), last = 0, m;
      while ((m = re.exec(text))) {
        frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var mk = document.createElement("mark"); mk.textContent = m[0]; frag.appendChild(mk);
        last = m.index + m[0].length; count++;
      }
      frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
    return count;
  }
  function run(){
    clearTimeout(timer);
    var terms = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    chapters.forEach(function(c, i){ c.innerHTML = originals[i]; });
    wireZoom();
    if (!terms.length) {
      chapters.forEach(function(c){ c.classList.remove("hidden"); });
      tocItems.forEach(function(li){ li.classList.remove("hidden"); });
      noResults.style.display = "none"; status.textContent = "";
      return;
    }
    var re = new RegExp(terms.map(escapeRe).join("|"), "gi"), shown = 0, hits = 0;
    chapters.forEach(function(c, i){
      var text = (c.textContent + " " + [].map.call(c.querySelectorAll("img"), function(im){ return im.alt; }).join(" ")).toLowerCase();
      var match = terms.every(function(t){ return text.indexOf(t) >= 0; });
      c.classList.toggle("hidden", !match);
      tocItems[i] && tocItems[i].classList.toggle("hidden", !match);
      if (match) { shown++; hits += highlight(c, re); }
    });
    noResults.style.display = shown ? "none" : "block";
    status.innerHTML = shown ? shown + " section" + (shown === 1 ? "" : "s") + " match, " + hits + " highlighted. <button id=\"clearSearch\" type=\"button\">Clear</button>"
                             : "No matches. <button id=\"clearSearch\" type=\"button\">Clear</button>";
    document.getElementById("clearSearch").onclick = function(){ q.value = ""; run(); q.focus(); };
    var first = document.querySelector("main mark");
    if (first) first.scrollIntoView({block: "center"});
  }
  q.addEventListener("input", function(){ clearTimeout(timer); timer = setTimeout(run, 180); });
  q.addEventListener("keydown", function(e){ if (e.key === "Escape") { q.value = ""; run(); } });
  document.addEventListener("keydown", function(e){
    if (e.key === "/" && document.activeElement !== q && !box.classList.contains("open")) { e.preventDefault(); q.focus(); q.select(); }
    if (e.key === "Escape") closeBox();
  });

  // Body links, next/previous links and browser Back must reveal their
  // destination too, not just links clicked in the contents.
  function reveal(hash){
    var id;
    try { id = decodeURIComponent(hash.slice(1)); } catch (e) { return null; }
    var target = document.getElementById(id);
    var ch = target && target.closest(".chapter");
    if (id === "contents" || (ch && ch.classList.contains("hidden"))) {
      q.value = ""; run(); target = document.getElementById(id);
    }
    if (id === "contents" && target) target.scrollTop = 0;
    return target;
  }
  function focusTarget(target){
    if (!target) return;
    target.setAttribute("tabindex", "-1");
    target.focus({preventScroll:true});
  }
  document.addEventListener("click", function(e){
    var a = e.target.closest('a[href^="#"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    focusTarget(reveal(a.getAttribute("href")));
  });
  window.addEventListener("hashchange", function(){
    var target = reveal(location.hash);
    if (target) { focusTarget(target); target.scrollIntoView(); }
  });
  document.getElementById("printManual").addEventListener("click", function(){ window.print(); });

  var box = document.getElementById("lightbox"), boxImg = box.querySelector("img"), opener = null;
  var closePicture = document.getElementById("closePicture");
  function closeBox(){ if (!box.classList.contains("open")) return; box.classList.remove("open");
    (opener && opener.isConnected ? opener : q).focus(); }
  box.addEventListener("keydown", function(e){ if (e.key === "Tab") { e.preventDefault(); closePicture.focus(); } });
  function wireZoom(){
    [].forEach.call(document.querySelectorAll("figure .zoom"), function(b){
      b.onclick = function(){ opener = b; var im = b.querySelector("img"); boxImg.src = im.src; boxImg.alt = im.alt;
        box.classList.add("open"); closePicture.focus(); };
    });
  }
  box.addEventListener("click", closeBox);
  wireZoom();

  // Highlight the chapter being read in the contents.
  var links = [].slice.call(document.querySelectorAll("#toc > li > a"));
  if ("IntersectionObserver" in window) {
    var obs = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if (!en.isIntersecting) return;
        links.forEach(function(a){
          var active = a.getAttribute("data-target") === en.target.id;
          a.classList.toggle("active", active);
          if (active) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
        });
      });
    }, {rootMargin: "0px 0px -70% 0px"});
    chapters.forEach(function(c){ obs.observe(c); });
  }
})();
"""


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--check", action="store_true", help="check the source only; write nothing")
    args = ap.parse_args(argv)
    with open(SOURCE, encoding="utf-8") as fh:
        text = fh.read()
    title, intro, chapters, problems, _ = parse(text)
    if problems:
        for p in problems:
            print("manual: " + p, file=sys.stderr)
        return 1
    if args.check:
        print("OK: manual source has %d chapters and every picture is present." % len(chapters))
        return 0
    page = build(title, intro, chapters, dashboard_version())
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(page)
    try:
        shown = os.path.relpath(args.out, ROOT)
    except ValueError:              # Windows: the output is on another drive
        shown = os.path.abspath(args.out)
    print("Built %s (%d chapters, %.1f MB)" % (shown, len(chapters), len(page) / 1e6))
    return 0


if __name__ == "__main__":
    sys.exit(main())
