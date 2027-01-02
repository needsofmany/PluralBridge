"""Presentation for archived technical references; source Markdown is unchanged."""
import html
import re

FILES = frozenset({'service-design-working-model.html', 'sql-server-database-build-and-load.html'})
ARCHIVE_ICON = '<svg class="model-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M10 12h4"/></svg>'
FILE_ICON = '<svg class="model-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/></svg>'
CHEVRON = '<svg class="model-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'


def render_archived_reference(title, body, filename):
    if filename not in FILES:
        raise ValueError('Unexpected archived reference: ' + filename)
    # The generator has already escaped literal source blocks. Preserve their text.
    body = re.sub(r'<pre><code class="language-([^"]+)">', r'<pre class="model-note-code" tabindex="0"><code class="language-\1">', body)
    parts = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', body, flags=re.S)
    intro = re.sub(r'<h1 id="([^"]+)">(.*?)</h1>', lambda m: f'<h1 class="model-note-heading" id="{m[1]}">{ARCHIVE_ICON}<span>{m[2]}</span></h1>', parts[0], count=1, flags=re.S)
    intro = intro.replace('</h1>', '</h1><div class="archive-reference-label"><span class="model-version-badge model-version-historical">Archived reference</span></div>', 1)
    panels = [f'<section class="section model-note-panel model-note-intro">{intro}</section>']
    for i in range(1, len(parts), 3):
        ident, heading, content = parts[i:i+3]
        if not content.strip():
            # Keep historical Markdown untouched; do not display empty panels.
            continue
        panels.append(f'<details class="section model-note-panel model-note-topic" id="{ident}" open>'
                      f'<summary><span class="model-note-summary-label">{FILE_ICON}<span role="heading" aria-level="2">{heading}</span></span>{CHEVRON}</summary>'
                      f'<div class="model-note-body">{content}</div></details>')
    safe_title = html.escape(title)
    content = '\n'.join(panels)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — PluralBridge Documentation</title>
  <meta name="description" content="{safe_title}. Archived PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/system-modeling-notes.css">
  <link rel="stylesheet" href="/src/css/system-modeling-versions.css">
  <link rel="stylesheet" href="/src/css/archived-reference.css">
</head>
<body class="system-modeling-notes-page archived-reference-page">
<header class="site-header"></header>
<main class="model-note-content">
{content}
  <div class="actions model-note-return"><a class="button" href="/docs.html#archived-references">Documentation Home</a></div>
</main>
<footer class="site-footer"><div class="footer-inner"><p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p><p>PluralBridge is an independent project by Needs of the Many.</p></div></footer>
<script src="/src/js/site-menu.js"></script>
</body>
</html>
'''
