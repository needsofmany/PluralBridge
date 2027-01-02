"""Presentation for the three Smart Switch technical recovery references."""
import html
import re

FILES = frozenset({
    'samsung-smart-switch-backup-layout.html',
    'samsung-smart-switch-photo-info-format.html',
    'samsung-smart-switch-sp-recovery.html',
})

ICONS = {
    'phone': '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/>',
    'scope': '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
    'key': '<circle cx="5" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10 5h10M10 12h10M10 19h10"/>',
    'folder': '<path d="M3 6h7l2 3h9v11H3V6Z"/>',
    'file': '<path d="M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8"/>',
    'back': '<path d="m12 6-6 6 6 6M6 12h15"/>',
    'chevron': '<path d="m9 6 6 6-6 6"/>',
}

def icon(name):
    return ('<svg class="schema-reference-icon" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true" focusable="false">'+ICONS[name]+'</svg>')


def safe_markdown(source, markdown_to_html):
    """Keep inline-code literals outside the generic emphasis parser; fenced text is unchanged."""
    known = {}
    prefix = 'PBMOBILELITERAL'
    while prefix in source: prefix += 'X'
    fenced = False
    lines = []
    for line in source.splitlines():
        if re.match(r'^```',line):
            fenced = not fenced
            lines.append(line)
            continue
        def hold(m):
            token=f'{prefix}{len(known):05d}TOKEN'
            known[token] = m.group(1)
            return token
        lines.append(line if fenced else re.sub(r'`([^`]+)`',hold,line))
    body=markdown_to_html('\n'.join(lines))
    def restore_id(m):
        value=m.group(1)
        for token, literal in known.items():
            if token.lower() in value:
                slug=re.sub(r'[^a-z0-9]+','-',literal.lower()).strip('-')
                value=value.replace(token.lower(),slug)
        value=re.sub(r'-+','-',value).strip('-') or 'section'
        return f'id="{value}"'
    body=re.sub(r'id="([^"]+)"',restore_id,body)
    for token,literal in known.items():
        body=body.replace(token,'<code>'+html.escape(literal,quote=False)+'</code>')
    return body


def style_content(content):
    def table(m):
        t=m.group(0)
        num=len(re.findall(r'<th>',t.partition('</thead>')[0]))
        t=t.replace('<table>',f'<table class="schema-reference-table mobile-recovery-table mobile-recovery-table-{num}">',1)
        t=t.replace('<th>','<th scope="col">')
        return '<div class="schema-reference-table-wrap" tabindex="0">'+t+'</div>'
    content=re.sub(r'<table>.*?</table>',table,content,flags=re.S)
    # The generator emits thematic separators as paragraphs. Panel boundaries supply the separation.
    content=content.replace('<p>---</p>','')
    content=re.sub(r'<pre><code class="language-([^"]+)">',
                   lambda m:'<pre class="schema-reference-tree mobile-recovery-code" tabindex="0"><code>',content)
    return content


def render_mobile_reference(title, source, markdown_to_html):
    body=style_content(safe_markdown(source,markdown_to_html))
    parts=re.split(r'<h2 id="([^"]+)">(.*?)</h2>',body,flags=re.S)
    intro=re.sub(r'<h1 id="([^"]+)">(.*?)</h1>',lambda m:f'<h1 class="schema-reference-heading" id="{m.group(1)}">{icon("phone")}<span>{m.group(2)}</span></h1>',parts[0],count=1,flags=re.S)
    panels=[f'<section class="section schema-reference-panel">{intro}</section>']
    for i in range(1,len(parts),3):
        ident,label,content=parts[i:i+3]
        symbol='scope' if ident=='scope' else 'key' if ident=='record-tree-key' else 'folder' if 'tree' in ident or 'backup' in ident else 'file'
        if ident in {'scope','record-tree-key'}:
            panels.append(f'<section class="section schema-reference-panel"><h2 class="schema-reference-heading" id="{ident}">{icon(symbol)}<span>{label}</span></h2>{content}</section>')
        else:
            open_attr = ' open' if ident == 'record-tree' else ''
            panels.append(f'<details class="section schema-reference-panel schema-reference-tree-panel mobile-recovery-topic" id="{ident}"{open_attr}>\n'
                          f'<summary><span class="schema-reference-summary-label">{icon(symbol)}<span class="schema-reference-tree-title" role="heading" aria-level="2">{label}</span></span>{icon("chevron")}</summary>\n'
                          f'<div class="schema-reference-details-body">{content}</div></details>')
    safe_title=html.escape(title)
    page='\n'.join(panels)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — PluralBridge Documentation</title>
  <meta name="description" content="{safe_title}. PluralBridge technical recovery documentation.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/schema-reference.css">
  <link rel="stylesheet" href="/src/css/mobile-recovery-reference.css">
</head>
<body class="schema-reference-page mobile-recovery-reference-page">
<header class="site-header"></header>
<main class="schema-reference-content">
{page}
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
