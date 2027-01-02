"""Render the system-modeling index from its canonical Markdown-generated body."""
import html
import re

TITLES = {
    'pluralbridge_focused_system_context_spine_note.md': 'Focused System Context Spine Note',
    'pluralbridge_reference_model_direction_note.md': 'Reference Model Direction Note',
    'pluralbridge_structural_model_examples.md': 'Structural Model Examples',
    'pluralbridge_therapist_concept_note.md': 'Therapist Concept Note',
    'pluralbridge_privilege_contribution_grant_note.md': 'Privilege Contribution Grant Note',
}
ICONS = {
    'model': '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-5h14v5"/>',
    'guide': '<path d="M12 6c-3-2-6-3-9-2v15c3-1 6 0 9 2 3-2 6-3 9-2V4c-3-1-6 0-9 2Z"/><path d="M12 6v15"/>',
    'file': '<path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/>',
    'list': '<path d="M10 6h11M10 12h11M10 18h11M3 5h2v3M3 11h2v3H3M3 17h2v3H3"/>',
    'shield': '<path d="m12 3 8 4v5c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V7Z"/><path d="m9 12 2 2 4-4"/>',
    'back': '<path d="m12 6-6 6 6 6M6 12h15"/>',
}


def icon(name):
    return ('<svg class="model-overview-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" '
            f'focusable="false">{ICONS[name]}</svg>')


def document_link(filename, show_filename=False):
    label = TITLES.get(filename, filename.removesuffix('.md').replace('_', ' ').replace('-', ' ').title())
    href = html.escape(filename.removesuffix('.md') + '.html', quote=True)
    filename = html.escape(filename)
    link = f'<a class="model-overview-link" href="{href}" title="{filename}">{html.escape(label)}</a>'
    if show_filename:
        link += f'<span class="model-overview-filename">{filename}</span>'
    return link


def guide_cards(content):
    table = re.search(r'<table>\s*<thead>.*?</thead>\s*<tbody>(.*?)</tbody>\s*</table>', content, re.S)
    if not table:
        return content
    rows = re.findall(r'<tr>\s*<td><code>([\w.-]+\.md)</code></td>\s*<td>(.*?)</td>\s*</tr>', table.group(1), re.S)
    if not rows or len(rows) != len(re.findall(r'<tr\b', table.group(1))):
        raise ValueError('Unexpected System Modeling overview file guide structure')
    cards = []
    for filename, description in rows:
        cards.append(f'<li class="model-overview-document">{icon("file")}<div class="model-overview-document-content">'
                     f'{document_link(filename, True)}<p>{description}</p></div></li>')
    return content[:table.start()] + '<ul class="model-overview-documents">\n' + '\n'.join(cards) + '\n</ul>' + content[table.end():]


def render_system_modeling_overview(title, body):
    sections = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', body, flags=re.S)
    intro = re.sub(r'<h1 id="([^"]+)">(.*?)</h1>',
                   lambda m: f'<h1 class="model-overview-heading" id="{m[1]}">{icon("model")}<span>{m[2]}</span></h1>',
                   sections[0], count=1, flags=re.S)
    panels = [f'<section class="section model-overview-panel">{intro}</section>']
    symbols = {'how-to-use-this-folder': 'guide', 'file-by-file-guide': 'file',
               'suggested-read-order': 'list', 'shared-design-boundaries': 'shield'}
    for offset in range(1, len(sections), 3):
        ident, heading, content = sections[offset:offset + 3]
        if ident == 'file-by-file-guide':
            content = guide_cards(content)
        elif ident == 'suggested-read-order':
            content = re.sub(r'<li><code>([\w.-]+\.md)</code></li>',
                             lambda m: '<li>' + document_link(m[1]) + '</li>', content)
            content = content.replace('<ol>', '<ol class="model-overview-order">')
        panels.append(f'<section class="section model-overview-panel" aria-labelledby="{ident}">'
                      f'<h2 class="model-overview-heading" id="{ident}">{icon(symbols.get(ident, "file"))}<span>{heading}</span></h2>'
                      f'{content}</section>')
    content = '\n'.join(panels)
    safe_title = html.escape(title)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — PluralBridge Documentation</title>
  <meta name="description" content="{safe_title}. PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/system-modeling-overview.css">
</head>
<body class="system-modeling-overview-page">
<header class="site-header"></header>
<main class="model-overview-content">
{content}
  <div class="actions model-overview-return">
    <a class="button" href="/docs.html#system-modeling">{icon('back')}<span>Documentation Home</span></a>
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
