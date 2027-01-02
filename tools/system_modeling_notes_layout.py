"""Shared presentation for the historical and current System Modeling notes."""
import html
import re


from system_modeling_versions import NOTE_FILES, PAIRS, version_banner

ICONS = {
    'model': '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-5h14v5"/>',
    'guide': '<path d="M12 6c-3-2-6-3-9-2v15c3-1 6 0 9 2 3-2 6-3 9-2V4c-3-1-6 0-9 2Z"/><path d="M12 6v15"/>',
    'file': '<path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/>',
    'key': '<circle cx="5" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10 5h10M10 12h10M10 19h10"/>',
    'shield': '<path d="m12 3 8 4v5c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V7Z"/><path d="m9 12 2 2 4-4"/>',
    'scope': '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
    'back': '<path d="m12 6-6 6 6 6M6 12h15"/>',
    'chevron': '<path d="m9 6 6 6-6 6"/>',
    'heart': '<path d="M20.8 8.6c0 4.2-4.7 8.3-8.8 11.6-4.1-3.3-8.8-7.4-8.8-11.6a4.7 4.7 0 0 1 8.8-2.4 4.7 4.7 0 0 1 8.8 2.4Z"/>',
}


def icon(name):
    return ('<svg class="model-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" '
            f'aria-hidden="true" focusable="false">{ICONS[name]}</svg>')


def symbol(ident):
    if ident == 'start-here' or ident.startswith('how-to-read'):
        return 'guide'
    if ident == 'quick-concept-key':
        return 'key'
    if any(word in ident for word in ('boundary', 'boundaries', 'privacy', 'invariant', 'rule', 'safety', 'what-this-note-is-not')):
        return 'shield'
    if re.match(r'^\d+-', ident) or 'relationship' in ident or 'model' in ident or 'stack' in ident:
        return 'model'
    if ident == 'purpose' or 'focus' in ident:
        return 'scope'
    if 'professional' in ident or 'therapist' in ident:
        return 'heart'
    return 'file'


def style_blocks(body):
    # Preserve literal code and tree whitespace. No syntax highlighter or Markdown
    # processing is applied to the already-escaped text within these blocks.
    return re.sub(r'<pre><code class="language-([^"]+)">',
                  r'<pre class="model-note-code" tabindex="0"><code class="language-\1">', body)


def style_status_table(body):
    """Present the status column using badges while preserving the source text."""
    def style_table(match):
        table = match[0]
        if not re.search(r'<thead>\s*<tr>\s*<th>Capability</th>\s*<th>Status</th>', table):
            return table

        def status(match):
            label, detail = match[1], match[2] or ''
            state = 'done' if label == 'Implemented' else 'progress'
            return (f'<td><span class="model-note-status model-note-status-{state}">{label}</span>'
                    f'{detail}</td>')

        return re.sub(r'<td>(Implemented|In progress|Approximately \d+%)(;[^<]*)?</td>', status, table)

    return re.sub(r'<table>.*?</table>', style_table, body, flags=re.S)


def render_system_modeling_note(title, body, filename):
    if filename not in NOTE_FILES:
        raise ValueError('Unexpected System Modeling note: ' + filename)
    sections = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', style_blocks(body), flags=re.S)
    intro = re.sub(r'<h1 id="([^"]+)">(.*?)</h1>',
                   lambda m: f'<h1 class="model-note-heading" id="{m[1]}">{icon(symbol(filename))}<span>{m[2]}</span></h1>',
                   sections[0], count=1, flags=re.S)
    index = 1
    # Four notes have a descriptive subtitle immediately after their H1.
    if len(sections) > 3 and sections[1] != 'start-here' and re.fullmatch(r'<h1[^>]*>.*?</h1>\s*', sections[0], flags=re.S):
        ident, label, text = sections[1:4]
        intro += f'<h2 class="model-note-subtitle" id="{ident}">{label}</h2>{text}'
        index = 4
    intro = intro.replace("</h1>", "</h1>" + version_banner(filename), 1)
    panels = [f'<section class="section model-note-panel model-note-intro">{intro}</section>']
    structural = filename == 'pluralbridge_plural_map_structural_models.html'
    for i in range(index, len(sections), 3):
        ident, label, text = sections[i:i+3]
        if ident == 'alpha-implementation-status':
            text = style_status_table(text)
        if structural and ident == 'the-twelve-canonical-models':
            text += '<div class="model-note-models" data-plural-map-models><noscript>Enable JavaScript to view the 12 sample Plural Maps.</noscript></div>'
        # These long working notes remain fully readable initially. Native
        # accordions permit a reader to collapse any section independently.
        panels.append(f'<details class="section model-note-panel model-note-topic" id="{ident}" open>'
                      f'<summary><span class="model-note-summary-label">{icon(symbol(ident))}'
                      f'<span role="heading" aria-level="2">{label}</span></span>{icon("chevron")}</summary>\n'
                      f'<div class="model-note-body">{text}</div></details>')
    safe_title = html.escape(title)
    content = '\n'.join(panels)
    category = next(pair[5] for pair in PAIRS if filename in (pair[1] + '.html', pair[3] + '.html'))
    model_assets = ('<link rel="stylesheet" href="/src/css/plural-map-models.css">\n'
                    '<script src="/src/js/plural-map-models.js" defer></script>') if structural else ''
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — PluralBridge Documentation</title>
  <meta name="description" content="{safe_title}. PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/system-modeling-notes.css">
  <link rel="stylesheet" href="/src/css/system-modeling-versions.css">
  {model_assets}
</head>
<body class="system-modeling-notes-page">
<header class="site-header"></header>
<main class="model-note-content">
{content}
  <div class="actions model-note-return">
    <a class="button" href="README.html">{icon('back')}<span>System Modeling Overview</span></a>
    <a class="button" href="/docs.html#{category}">{icon('back')}<span>Documentation Home</span></a>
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
