"""Page-specific layout for the Markdown-backed technical documentation overview."""

import html
import re


ICON_PATHS = {
    "book": '<path d="M12 6c-3-2-6-3-9-2v15c3-1 6 0 9 2 3-2 6-3 9-2V4c-3-1-6 0-9 2ZM12 6v15"/>',
    "compass": '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
    "braces": '<path d="M9 3H7c-2 0-2 2-2 4v3c0 1-1 2-3 2 2 0 3 1 3 2v3c0 2 0 4 2 4h2m6-18h2c2 0 2 2 2 4v3c0 1 1 2 3 2-2 0-3 1-3 2v3c0 2 0 4-2 4h-2"/>',
    "database": '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    "phone": '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/>',
    "route": '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h8a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h8"/>',
    "branch": '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 7v10c0-7 12-3 12-9"/>',
    "file": '<path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/>',
    "folder": '<path d="M3 6h7l2 3h9v11H3V6Z"/>',
    "image": '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-4 5 5"/>',
    "history": '<path d="M3 12a9 9 0 1 1 3 7M3 5v7h7M12 7v5l3 3"/>',
    "network": '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-5h14v5"/>',
    "shield": '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6ZM12 8v5m0 3h.01"/>',
    "download": '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    "back": '<path d="m12 6-6 6 6 6M6 12h15"/>',
}
SECTION_ICONS = {
    "using-our-technical-references": "compass",
    "application-export-formats-json": "braces",
    "pluralbridge-data-store": "database",
    "mobile-data-recovery-forensics": "phone",
    "where-to-begin": "route",
    "documentation-provenance": "branch",
}
REFERENCE_ICONS = {
    "samsung-smart-switch-simply-db-format.html": "database",
    "pluralbridge-db-schema-format.html": "database",
    "diagram-viewer.html?v=3": "network",
    "samsung-smart-switch-backup-layout.html": "folder",
    "samsung-smart-switch-photo-info-format.html": "image",
    "samsung-smart-switch-sp-recovery.html": "history",
}


def icon(name):
    return ('<svg class="schema-overview-icon" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true" focusable="false">'
            + ICON_PATHS[name] + '</svg>')


def heading(level, ident, label, symbol):
    return (f'<h{level} id="{ident}" class="schema-overview-heading">'
            f'{icon(symbol)}<span>{label}</span></h{level}>')


def clean_content(content):
    # The repository-only reference remains in Markdown, outside the public layout.
    content = re.sub(r'<p>&lt;!-- Repository-only reference.*?--&gt;</p>', '', content, flags=re.S)
    content = re.sub(r'<blockquote>(.*?)</blockquote>',
                     lambda m: '<aside class="schema-overview-privacy" role="note">'
                     + icon('shield') + '<div>' + m.group(1) + '</div></aside>', content, flags=re.S)
    def download(match):
        href, label = match.groups()
        return (f'<div class="actions schema-overview-actions"><a class="button" href="{href}" download>'
                f'{icon("download")}<span>{label}</span></a></div>')
    return re.sub(r'<p><a href="([^"<>]+\.(?:json|sql))">(Download [^<]+)</a></p>', download, content)


def reference_rows(content, section_id):
    # The Markdown parser owns inline markup and links; this layer only groups headings.
    pieces = re.split(r'<h3 id="([^"]+)">(.*?)</h3>', content, flags=re.S)
    out = [pieces[0]]
    for i in range(1, len(pieces), 3):
        _, label, details = pieces[i:i+3]
        # Markdown link headings yield generated IDs containing the Markdown source.
        href = re.search(r'<a href="([^"]+)">', label)
        symbol = REFERENCE_ICONS.get(href.group(1), 'file') if href else 'file'
        if section_id == 'where-to-begin':
            out.append(f'<div class="schema-overview-reading"><h3>{label}</h3>{details}</div>')
        else:
            out.append(f'<div class="schema-overview-reference">{icon(symbol)}<div><h3>{label}</h3>{details}</div></div>')
    return '\n'.join(out)


def render_schema_overview(title, body):
    parts = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', clean_content(body), flags=re.S)
    intro = re.sub(r'<h1 id="[^"]+">(.*?)</h1>',
                   lambda m: heading(1, 'technical-documentation-overview', m.group(1), 'book'), parts[0], count=1, flags=re.S)
    sections = ['<section class="section schema-overview-panel">' + intro + '</section>']
    # Preserve historical section fragments for existing inbound links.
    legacy_ids = {'using-our-technical-references': 'how-to-use-this-folder', 'application-export-formats-json': 'file-by-file-guide', 'where-to-begin': 'suggested-read-order-for-outside-developers', 'documentation-provenance': 'provenance-note'}
    for i in range(1, len(parts), 3):
        ident, label, content = parts[i:i+3]
        section_anchor = f' id="{legacy_ids[ident]}"' if ident in legacy_ids else ''
        sections.append(f'<section class="section schema-overview-panel"{section_anchor}>'
                        + heading(2, ident, label, SECTION_ICONS.get(ident, 'file'))
                        + reference_rows(content, ident) + '</section>')
    panels = '\n'.join(sections)
    safe_title = html.escape(title)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — PluralBridge Documentation</title>
  <meta name="description" content="Technical documentation for PluralBridge interoperability, data store architecture and mobile recovery.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/schema-overview.css">
</head>
<body class="schema-overview-page">
<header class="site-header"></header>
<main class="schema-overview-content" id="schema-docs-overview">
{panels}
  <div class="actions schema-overview-return"><a class="button" href="/docs.html">{icon('back')}<span>Return to Documentation Home</span></a></div>
</main>
<footer class="site-footer">
  <div class="footer-inner">
    <p>PluralBridge is an independent project by Needs of the Many.</p>
    <p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p>
  </div>
</footer>
<script src="/src/js/site-menu.js"></script>
</body>
</html>
'''
