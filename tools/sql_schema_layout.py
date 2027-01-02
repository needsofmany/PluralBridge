"""SQL Server catalog layout, using the shared technical reference components."""
import html
import re
from schema_reference_layout import heading, icon, details, wrap_tables


def render_sql_schema(title, body):
    body=wrap_tables(body).replace('schema-reference-table-status','sql-schema-columns')
    pieces=re.split(r'<h2 id="([^"]+)">(.*?)</h2>',body,flags=re.S)
    intro=re.sub(r'<h1 id="([^"]+)">(.*?)</h1>',lambda m: heading(1,m.group(1),m.group(2),'records'),pieces[0],count=1,flags=re.S)
    panels=[f'<section class="section schema-reference-panel" id="pluralbridge-working-db-schema-format-observed">{intro}</section>']
    for i in range(1,len(pieces),3):
        ident,label,content=pieces[i:i+3]
        if ident=='scope':
            def action(m):
                href,text=m.groups(); attr=' download' if href.endswith(('.sql','.webp')) else ''
                glyph='download' if attr else 'tree'
                return f'<a class="button" href="{href}"{attr}>{icon(glyph)}<span>{text}</span></a>'
            content=re.sub(r'(?:<p><a href="[^"]+">(?:Download|View) [^<]+</a></p>\s*)+',
                           lambda m:'<div class="actions sql-schema-actions">'+re.sub(r'<p><a href="([^"]+)">([^<]+)</a></p>',action,m.group(0))+'</div>',content)
        else:
            entries=re.split(r'<h3 id="([^"]+)">(.*?)</h3>',content,flags=re.S)
            parts=[entries[0]]
            for j in range(1,len(entries),3):
                entry_id,entry_title,entry_body=entries[j:j+3]
                parts.append(details(entry_id,icon('records')+f'<span>{entry_title}</span>',entry_body,'schema-reference-record'))
            content='\n'.join(parts)
        symbol='scope' if ident=='scope' else 'notes' if ident=='provenance' else 'records'
        panels.append(f'<section class="section schema-reference-panel">{heading(2,ident,label,symbol)}{content}</section>')
    safe=html.escape(title)
    panels_html='\n'.join(panels)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe} — PluralBridge Documentation</title>
  <meta name="description" content="SQL Server data store catalog for the PluralBridge Alpha schema snapshot.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/schema-reference.css">
  <link rel="stylesheet" href="/src/css/sql-schema.css">
</head>
<body class="schema-reference-page sql-schema-page">
<header class="site-header"></header>
<main class="schema-reference-content">
{panels_html}
<div class="actions schema-reference-return">
  <a class="button" href="README.html">{icon('back')}<span>Technical Documentation Overview</span></a>
  <a class="button" href="/docs.html">{icon('back')}<span>Documentation Home</span></a>
</div>
</main>
<footer class="site-footer"><div class="footer-inner"><p>PluralBridge is an independent project by Needs of the Many.</p><p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p></div></footer>
<script src="/src/js/site-menu.js"></script>
</body>
</html>
'''
