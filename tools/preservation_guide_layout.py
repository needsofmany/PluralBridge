"""Presentation for the shutdown and data preservation documentation.

All prose, links, recovery statuses and brand images come from the Markdown
renderer. This module supplies the document's panel and control structure.
"""
import re


ICONS = {
    "archive": '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M10 13h4"/>',
    "shield": '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6Z"/><path d="m8 12 3 3 5-6"/>',
    "drive": '<rect x="3" y="12" width="18" height="8" rx="2"/><path d="m3 12 4-8h10l4 8M7 16h.01M11 16h.01"/>',
    "copy": '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    "lock": '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/>',
    "phone": '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    "code": '<path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16"/>',
    "book": '<path d="M12 6C9 3 5 3 2 4v16c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 2Zm0 0v15"/>',
    "history": '<path d="M3 12a9 9 0 1 1 3 7M3 5v7h7M12 7v5l3 3"/>',
    "warning": '<path d="m12 3 10 18H2L12 3Zm0 6v5m0 3h.01"/>',
    "branch": '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M6 9v6m12-6a9 9 0 0 1-9 9"/>',
}

SECTION_ICONS = {
    "simply-plural-shutdown-and-data-preservation": "archive",
    "if-you-already-have-a-simply-plural-export": "shield",
    "if-you-do-not-have-an-export": "phone",
    "for-application-developers": "code",
    "related-guidance": "book",
}
LINK_ICONS = {
    "/simply-plural-shutdown.html": "archive",
    "/export-now.html": "history",
    "/safety.html": "shield",
    "/browser-app.html": "branch",
}
STATUS_CLASSES = {"Confirmed": "confirmed", "In progress": "progress"}
HEADING = re.compile(r'<h([12]) id="([^"]+)">(.*?)</h\1>', re.S)
FOOTER = re.compile(r'\s*(<p>PluralBridge is an independent project by Needs of the Many\.</p>)\s*'
                    r'(<p>PluralBridge is not affiliated with Simply Plural or Apparyllis\.</p>)\s*\Z')


def icon(name):
    return ('<svg class="preservation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" '
            f'aria-hidden="true" focusable="false">{ICONS[name]}</svg>')


def button(href, label, primary=False):
    classes = "button preservation-button" + (" primary" if primary else "")
    return f'<a class="{classes}" href="{href}">{icon(LINK_ICONS.get(href, "book"))}{label}</a>'


def actions(links):
    return '<div class="actions preservation-actions">\n' + "\n".join(links) + '\n</div>'


def backup_rows(content):
    def decorate(match):
        label, detail = match.groups()
        symbols = {"Maintain a local copy": "drive", "Maintain a second backup": "copy",
                   "Protect your privacy": "lock"}
        return (f'<li>{icon(symbols.get(label, "shield"))}<div>'
                f'<strong>{label}</strong><p>{detail.strip()}</p></div></li>')

    content = re.sub(r'<li><strong>(.*?)</strong>:\s*(.*?)</li>', decorate, content, flags=re.S)
    return content.replace("<ul>", '<ul class="preservation-backup-list">', 1)


def recovery_table(match):
    table = match.group(0).replace("<table>", '<table class="preservation-recovery-table" aria-labelledby="current-recovery-status">', 1)
    table = table.replace("<th>", '<th scope="col">')

    def row(m):
        device, status = m.groups()
        device = re.sub(r'(<img[^>]*>)\s*(.*)', r'\1<span>\2</span>', device, flags=re.S)
        device = device.replace("<img ", '<img class="preservation-device-logo" ', 1)
        kind = STATUS_CLASSES.get(status, "neutral")
        return (f'<tr><th scope="row"><div class="preservation-device">{device}</div></th>'
                f'<td><span class="preservation-status preservation-status-{kind}">{status}</span></td></tr>')

    table = re.sub(r'<tr>\s*<td>(.*?)</td>\s*<td>(.*?)</td>\s*</tr>', row, table, flags=re.S)
    return f'<div class="preservation-table-wrap">\n{table}\n</div>'


def recovery_panel(content):
    content = re.sub(r'<table>.*?</table>', recovery_table, content, flags=re.S)
    content = re.sub(
        r'<blockquote>\s*<p><strong>(.*?)</strong>:\s*(.*?)</p>\s*</blockquote>',
        lambda m: ('<aside class="preservation-warning">'
                   f'<div class="preservation-warning-heading">{icon("warning")}<strong>{m[1]}</strong></div>'
                   f'<p>{m[2]}</p></aside>'),
        content, flags=re.S)
    return re.sub(r'<p><a href="([^"]+)">(.*?)</a></p>',
                  lambda m: actions([button(m[1], m[2], primary=True)]), content)


def related_actions(content):
    # Only convert a list composed exclusively of standalone navigation links.
    return re.sub(
        r'<ul>\s*(?:<li><a href="[^"]+">[^<]+</a>\s*</li>\s*)+</ul>',
        lambda m: actions(button(href, label) for href, label in
                          re.findall(r'<a href="([^"]+)">([^<]+)</a>', m[0])),
        content, flags=re.S)


def render_preservation_guide(body):
    footer = FOOTER.search(body)
    if footer is None:
        raise ValueError("Preservation guide is missing its independence statements")
    footer_html = ('<footer class="site-footer">\n'
                   '    <div class="footer-inner">\n'
                   f'        {footer[1]}\n        {footer[2]}\n'
                   '    </div>\n</footer>\n')
    body = body[:footer.start()]
    headings = list(HEADING.finditer(body))
    if not headings or headings[0].start() != 0 or headings[0][1] != "1":
        raise ValueError("Preservation guide must begin with its document title")
    formatters = {
        "if-you-already-have-a-simply-plural-export": backup_rows,
        "if-you-do-not-have-an-export": recovery_panel,
        "related-guidance": related_actions,
    }
    panels = []
    for i, heading in enumerate(headings):
        level, ident, title = heading.groups()
        end = headings[i + 1].start() if i + 1 < len(headings) else len(body)
        content = body[heading.end():end].strip()
        if ident in formatters:
            content = formatters[ident](content)
        panels.append(
            f'<section class="section preservation-panel" aria-labelledby="{ident}">\n'
            f'<h{level} class="preservation-heading" id="{ident}">'
            f'{icon(SECTION_ICONS.get(ident, "book"))}<span>{title}</span></h{level}>\n'
            f'{content}\n</section>')
    return "\n\n".join(panels), footer_html
