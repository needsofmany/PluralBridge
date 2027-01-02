"""Render paired project documentation and the roadmap comparison."""
import html
import re

PAIRS = (
    ('Roadmap', 'roadmap', 'Roadmap and post-release task list', 'roadmap-2027-01', 'January development roadmap'),
    ('Release history', 'tag_tasks', 'Release and tag task history', 'tag-tasks-2027-01', 'January release and development history'),
    ('Contributing', 'contributing', 'Contributing guide', 'contributing-2027-01', 'January contributing guide'),
)
FILES = frozenset(s + '.html' for p in PAIRS for s in (p[1], p[3])) | {'roadmap-comparison.html'}


def project_index():
    prefix = 'docs/project/'
    rows = ''.join(f'<tr><th scope="row">{html.escape(label)}</th>'
                   f'<td><a href="{prefix}{old}.html">{html.escape(ot)}</a></td>'
                   f'<td><a href="{prefix}{new}.html">{html.escape(nt)}</a></td></tr>\n'
                   for label, old, ot, new, nt in PAIRS)
    return ('<p>Our earlier project documents are preserved alongside their January 2027 counterparts, showing how development priorities and contributor guidance have evolved.</p>\n'
            '<div class="model-version-table-wrap" tabindex="0" role="region" aria-label="Original and January project documents">'
            '<table class="model-version-table"><thead><tr><th scope="col">Document</th><th scope="col">Earlier version</th>'
            '<th scope="col">January 2027</th></tr></thead><tbody>\n' + rows + '</tbody></table></div>\n'
            '<p class="project-comparison-link"><a href="docs/project/roadmap-comparison.html">Roadmap comparison: original vs. current direction</a><span>Review the full side-by-side comparison, including new work, changed priorities and items proposed for removal or review.</span></p>')


def version_banner(filename):
    if filename == 'roadmap-comparison.html':
        return ('<div class="model-version-banner"><span class="model-version-badge model-version-current">January 2027 · Roadmap comparison</span>'
                '<p>Compare the <a href="roadmap.html">original roadmap</a> and the <a href="roadmap-2027-01.html">January roadmap</a>. This is the full working comparison, including proposals that require review.</p></div>')
    for _, old, ot, new, nt in PAIRS:
        if filename == old + '.html':
            return ('<div class="model-version-banner"><span class="model-version-badge model-version-historical">Earlier version · Historical record</span>'
                    f'<p>Preserved in its original form. Read the <a href="{new}.html">{html.escape(nt)}</a> for the January 2027 update.</p></div>')
        if filename == new + '.html':
            return ('<div class="model-version-banner"><span class="model-version-badge model-version-current">January 2027 · Development update</span>'
                    f'<p>Earlier version: <a href="{old}.html">{html.escape(ot)}</a>.</p></div>')
    raise ValueError('Unknown project document: ' + filename)


def style_tables(body):
    """Color-code explicitly marked statuses in generated table cells only."""
    def table(match):
        result = match[0]
        def status(m):
            label = m[1]
            if label in ('Done', 'Implemented'):
                state = 'model-note-status-done'
            elif label == 'Planned':
                state = 'project-status-planned'
            else:
                state = 'model-note-status-progress'
            return f'<span class="model-note-status {state}">{label}</span>'
        return re.sub(r'<strong>(Done|Implemented|In progress|Planned|\d+% complete)</strong>', status, result)
    return re.sub(r'<table>.*?</table>', table, body, flags=re.S)


def render_project_documentation(title, body, filename):
    if filename not in FILES:
        raise ValueError('Unknown project document: ' + filename)
    # Retain the original parsed content and code; add presentation only.
    body = re.sub(r'<pre><code class="language-([^"]+)">', r'<pre class="model-note-code" tabindex="0"><code class="language-\1">', body)
    if filename in ('roadmap-2027-01.html', 'roadmap-comparison.html'):
        body = style_tables(body)
    sections = re.split(r'<h2 id="([^"]+)">(.*?)</h2>', body, flags=re.S)
    intro = re.sub(r'<h1 id="([^"]+)">(.*?)</h1>', r'<h1 class="model-note-heading" id="\1">\2</h1>', sections[0], count=1, flags=re.S)
    intro = intro.replace('</h1>', '</h1>' + version_banner(filename), 1)
    panels = [f'<section class="section model-note-panel model-note-intro">{intro}</section>']
    chevron = '<svg class="model-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
    for index in range(1, len(sections), 3):
        ident, label, text = sections[index:index + 3]
        # Keep the most recent recorded tag open; older tags are independently expandable.
        expanded = ' open' if filename != 'tag_tasks.html' or index == 1 else ''
        panels.append(f'<details class="section model-note-panel model-note-topic" id="{ident}"{expanded}>'
                      f'<summary><span class="model-note-summary-label"><span role="heading" aria-level="2">{label}</span></span>{chevron}</summary>'
                      f'<div class="model-note-body">{text}</div></details>')
    content = '\n'.join(panels)
    safe = html.escape(title)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe} — PluralBridge Documentation</title>
  <meta name="description" content="{safe}. PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/system-modeling-notes.css">
  <link rel="stylesheet" href="/src/css/system-modeling-versions.css">
  <link rel="stylesheet" href="/src/css/project-documentation.css">
</head>
<body class="system-modeling-notes-page project-documentation-page">
<header class="site-header"></header>
<main class="model-note-content">
{content}
  <div class="actions model-note-return"><a class="button" href="/docs.html#project">Documentation Home</a></div>
</main>
<footer class="site-footer"><div class="footer-inner"><p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p><p>PluralBridge is an independent project by Needs of the Many.</p></div></footer>
<script src="/src/js/site-menu.js"></script>
</body>
</html>
'''
