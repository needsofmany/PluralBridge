"""Shared presentation for observed JSON schema references. Markdown owns the data."""

import html
import re
from collections import Counter


REFERENCE_FILES = frozenset({
    'simply-plural-export-format.html',
    'simply-plural-export-format-updated-from-pluralkit.html',
    'samsung-smart-switch-simply-db-format.html',
})

ICONS = {
    'file': '<path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/>',
    'scope': '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
    'key': '<circle cx="5" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10 5h10M10 12h10M10 19h10"/>',
    'tree': '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-5h14v5"/>',
    'records': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    'nested': '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    'unresolved': '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 1 1 5.6 1.5c-.8 1.4-2.7 1.8-2.7 3.5m0 3h.01"/>',
    'notes': '<path d="M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h5"/>',
    'download': '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    'back': '<path d="m12 6-6 6 6 6M6 12h15"/>',
    'chevron': '<path d="m9 6 6 6-6 6"/>',
}
SECTION_ICONS = {'scope':'scope','record-tree-key':'key','record-tree':'tree',
                 'record-types':'records','source-derived-nested-shapes':'nested',
                 'remaining-unresolved-collections':'unresolved','notes':'notes'}


def icon(name):
    return ('<svg class="schema-reference-icon" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true" focusable="false">'
            + ICONS[name] + '</svg>')


def heading(level, ident, label, symbol):
    return (f'<h{level} id="{ident}" class="schema-reference-heading">'
            f'{icon(symbol)}<span>{label}</span></h{level}>')


def wrap_tables(content):
    # Markdown escape before a literal angle bracket is presentation syntax.
    # Leave all field names, values, ordering and descriptions intact.
    def wrap(match):
        table = match.group(0).replace(r'\&lt;', '&lt;')
        header_count = len(re.findall(r'<th>', table.partition('</thead>')[0]))
        kind = 'fields' if header_count == 3 else 'status'
        table = table.replace('<table>', f'<table class="schema-reference-table schema-reference-table-{kind}">', 1)
        table = table.replace('<th>', '<th scope="col">')
        return '<div class="schema-reference-table-wrap" tabindex="0">' + table + '</div>'
    return re.sub(r'<table>.*?</table>', wrap, content, flags=re.S)


def downloads(content):
    def replace(match):
        filename = match.group(1)
        return (f'<div class="actions schema-reference-download"><a class="button" href="{filename}" download>'
                f'{icon("download")}<span>Download inferred JSON schema</span></a></div>'
                f'<p class="schema-reference-filename"><code>{filename}</code></p>')
    return re.sub(r'<ul>\s*<li><code>([A-Za-z0-9_.-]+\.json)</code>\s*</li>\s*</ul>', replace, content)


def details(ident, label, content, style, *, default_open=False):
    open_attr = ' open' if default_open else ''
    return (f'<details class="{style}" id="{ident}"{open_attr}>\n'
            f'<summary><span class="schema-reference-summary-label">{label}</span>{icon("chevron")}</summary>\n'
            f'<div class="schema-reference-details-body">{content}</div>\n</details>')


def record_rows(content, seen):
    pieces = re.split(r'<h3 id="([^"]+)">(.*?)</h3>', content, flags=re.S)
    out = [pieces[0]]
    for i in range(1, len(pieces), 3):
        ident, label, body = pieces[i:i+3]
        seen[ident] += 1
        unique = ident if seen[ident] == 1 else f'{ident}-{seen[ident]}'
        status = re.match(r'\[([🟢🟡🟠🔴])\]\s*(.*)', label, re.S)
        if status:
            dot, name = status.groups()
            meaning = {'🟢':'Documented record','🟡':'Variant or special case','🟠':'Known container','🔴':'Unknown shape'}[dot]
            label = f'<span class="schema-reference-record-status" role="img" aria-label="{meaning}">{dot}</span><span>{name}</span>'
        else:
            label = f'{icon("nested")}<span>{label}</span>'
        out.append(details(unique, label, body, 'schema-reference-record'))
    return '\n'.join(out)


def render_schema_reference(title, body, filename):
    if filename not in REFERENCE_FILES:
        raise ValueError(f'Unknown schema reference: {filename}')
    sections = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', wrap_tables(body), flags=re.S)
    intro = re.sub(r'<h1 id="([^"]+)">(.*?)</h1>', lambda m: heading(1,m.group(1),m.group(2),'file'), sections[0], count=1, flags=re.S)
    supplement = filename == 'simply-plural-export-format-updated-from-pluralkit.html'
    if supplement:
        intro += '<p class="schema-reference-subtitle">Supplementary source-derived format notes</p>'
    panels = [f'<section class="section schema-reference-panel">{intro}</section>']
    seen = Counter()
    for i in range(1,len(sections),3):
        ident, label, content = sections[i:i+3]
        symbol = SECTION_ICONS.get(ident, 'file')
        if ident == 'record-tree':
            # The tree is plain text. Use no syntax highlighter or Markdown in the code.
            content = content.replace('<pre><code class="language-text">','<pre class="schema-reference-tree"><code>')
            panels.append(details(ident, icon(symbol) + '<span class="schema-reference-tree-title">' + label + '</span>', content, 'section schema-reference-panel schema-reference-tree-panel', default_open=True))
            continue
        if ident in {'record-types','source-derived-nested-shapes'}:
            content = record_rows(content, seen)
        elif ident == 'scope':
            content = downloads(content)
        panels.append(f'<section class="section schema-reference-panel">{heading(2,ident,label,symbol)}{content}</section>')
    panels_html = '\n'.join(panels)
    page_title = html.escape(title + (' — Supplementary Notes' if supplement else ''))
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{page_title} — PluralBridge Documentation</title>
  <meta name="description" content="{page_title}. PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/schema-reference.css">
</head>
<body class="schema-reference-page">
<header class="site-header"></header>
<main class="schema-reference-content">
{panels_html}
  <div class="actions schema-reference-return">
    <a class="button" href="README.html">{icon('back')}<span>Technical Documentation Overview</span></a>
    <a class="button" href="/docs.html">{icon('back')}<span>Documentation Home</span></a>
  </div>
</main>
<footer class="site-footer"><div class="footer-inner">
  <p>PluralBridge is an independent project by Needs of the Many.</p>
  <p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p>
</div></footer>
<script src="/src/js/site-menu.js"></script>
</body>
</html>
'''
