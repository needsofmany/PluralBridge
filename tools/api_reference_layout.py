"""Render PluralBridge's public endpoint reference from an OpenAPI snapshot."""
import html
import re
from collections import defaultdict

METHODS = ('get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace')


def esc(value):
    return html.escape(str(value), quote=True)


def deref(spec, value):
    if not isinstance(value, dict):
        return {}
    ref = value.get('$ref', '')
    if ref.startswith('#/'):
        target = spec
        try:
            for piece in ref[2:].split('/'):
                target = target[piece.replace('~1', '/').replace('~0', '~')]
            return target if isinstance(target, dict) else {}
        except (KeyError, TypeError):
            return {}
    return value


def schema_type(schema):
    if not isinstance(schema, dict) or not schema:
        return 'Not declared'
    if '$ref' in schema:
        return schema['$ref'].split('/')[-1].replace('~1', '/').replace('~0', '~')
    if schema.get('type') == 'array':
        return 'array of ' + schema_type(schema.get('items', {}))
    for key in ('oneOf', 'anyOf', 'allOf'):
        if key in schema:
            return (' + ' if key == 'allOf' else ' / ').join(schema_type(x) for x in schema[key])
    name = schema.get('type', 'object' if 'properties' in schema else 'Not declared')
    if isinstance(name, list):
        name = ' / '.join(name)
    if schema.get('format'):
        name += ' (' + schema['format'] + ')'
    if schema.get('nullable'):
        name += ' or null'
    return name


def group_name(path, op):
    tags = op.get('tags', [])
    raw = str(tags[0]) if tags else path.split('/')[2] if len(path.split('/')) > 2 else 'API'
    raw = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', raw).replace('-', ' ').replace('_', ' ')
    return raw[:1].upper() + raw[1:]


def operations(spec):
    grouped = defaultdict(list)
    for path, item in sorted(spec['paths'].items()):
        for method in METHODS:
            if method not in item:
                continue
            op = item[method]
            grouped[group_name(path, op)].append((method, path, item, op))
    return sorted(grouped.items(), key=lambda row: (row[0].lower() != 'account', row[0].lower()))


def auth_label(spec, op):
    security = op.get('security', spec.get('security'))
    if security is None:
        return 'Not declared in OpenAPI'
    if not security:
        return 'No security requirement declared'
    schemes = sorted({key for requirement in security for key in requirement})
    prefix = 'Optional: ' if any(not requirement for requirement in security) else 'Required: '
    return prefix + ', '.join(schemes) if schemes else 'No security requirement declared'


def table(headers, rows):
    if not rows:
        return ''
    head = ''.join(f'<th scope="col">{esc(x)}</th>' for x in headers)
    body = ''.join('<tr>' + ''.join(f'<td>{esc(x)}</td>' for x in row) + '</tr>' for row in rows)
    return f'<div class="api-reference-table-wrap" tabindex="0"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def fields(spec, schema):
    resolved = deref(spec, schema)
    required = set(resolved.get('required', []))
    return [(name, schema_type(value), 'Yes' if name in required else 'Not declared', value.get('description', ''))
            for name, value in resolved.get('properties', {}).items() if isinstance(value, dict)]


def media_details(spec, content, show_fields):
    if not content:
        return '<p class="api-reference-muted">No body schema declared.</p>'
    result = []
    for media, definition in sorted(content.items()):
        schema = definition.get('schema', {})
        result.append(f'<p><code>{esc(media)}</code> · {esc(schema_type(schema))}</p>')
        if show_fields:
            result.append(table(('Field', 'Type', 'Required', 'Description'), fields(spec, schema)))
    return ''.join(result)


def endpoint_details(spec, item, op):
    result = [f'<p class="api-reference-auth"><strong>Authentication:</strong> {esc(auth_label(spec, op))}</p>']
    if op.get('description') and op.get('description') != op.get('summary'):
        result.append(f'<p>{esc(op["description"])}</p>')
    params = {}
    for p in item.get('parameters', []) + op.get('parameters', []):
        p = deref(spec, p)
        if p.get('name'):
            params[(p.get('name'), p.get('in'))] = p
    rows = [(p['name'], p.get('in', ''), schema_type(p.get('schema', {})),
             'Yes' if p.get('required') else 'No', p.get('description', '')) for p in params.values()]
    if rows:
        result.append('<h3>Parameters</h3>' + table(('Name', 'Location', 'Type', 'Required', 'Description'), rows))
    if op.get('requestBody'):
        body = deref(spec, op['requestBody'])
        result.append('<h3>Request body</h3>')
        if body.get('description'):
            result.append(f'<p>{esc(body["description"])}</p>')
        result.append(f'<p>Required: {"Yes" if body.get("required") else "No"}</p>')
        result.append(media_details(spec, body.get('content', {}), True))
    result.append('<h3>Responses</h3>')
    responses = op.get('responses', {})
    if responses:
        for status, definition in sorted(responses.items()):
            response = deref(spec, definition)
            result.append(f'<div class="api-response"><p><strong>{esc(status)}</strong> {esc(response.get("description", ""))}</p>')
            if response.get('content'):
                result.append(media_details(spec, response['content'], False))
            else:
                result.append('<p class="api-reference-muted">No response body schema declared.</p>')
            result.append('</div>')
    else:
        result.append('<p class="api-reference-muted">No responses declared.</p>')
    return ''.join(result)


def render_api_reference(spec):
    groups = operations(spec)
    count = sum(len(rows) for _, rows in groups)
    sections = []
    index = 0
    for group, rows in groups:
        items = []
        for method, path, item, op in rows:
            index += 1
            label = f'<span class="api-endpoint-summary">{esc(op["summary"])}</span>' if op.get('summary') else ''
            deprecated = '<span class="api-endpoint-deprecated">Deprecated</span>' if op.get('deprecated') else ''
            items.append(f'<details class="api-endpoint" id="endpoint-{index}"><summary>'
                         f'<span class="api-method api-method-{method}">{method.upper()}</span>'
                         f'<span class="api-endpoint-name"><code>{esc(path)}</code>{label}</span>{deprecated}<span class="api-chevron" aria-hidden="true">›</span>'
                         f'</summary><div class="api-endpoint-body">{endpoint_details(spec, item, op)}</div></details>')
        sections.append(f'<details class="section api-group" open><summary><span>{esc(group)} '
                        f'<span class="api-group-count">({len(rows)})</span></span><span class="api-chevron" aria-hidden="true">›</span></summary>'
                        '<div class="api-group-body">' + '\n'.join(items) + '</div></details>')
    content = '\n'.join(sections)
    version = esc(spec.get('info', {}).get('version', 'Unspecified'))
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>API Endpoint Reference — PluralBridge Documentation</title>
  <meta name="description" content="Generated PluralBridge REST API contract reference.">
  <link rel="stylesheet" href="/src/css/style.css">
  <link rel="stylesheet" href="/src/css/api-reference.css">
</head>
<body class="api-reference-page">
<header class="site-header"></header>
<main class="api-reference-content">
  <section class="section api-reference-intro">
    <h1 id="api-endpoint-reference">REST API Endpoint Reference</h1>
    <p>Generated from the PluralBridge API's OpenAPI contract. This reference covers registered REST API routes; browser assets and non-API routes are excluded.</p>
    <p class="api-reference-meta"><strong>{count} endpoints</strong> across {len(groups)} groups · API version {version}</p>
    <p>Authentication, request and response details are shown as declared by the contract. Missing authentication metadata does not establish anonymous access. Authorization remains enforced by the API.</p>
    <div class="actions"><a class="button" href="pluralbridge-api.openapi.json" download>Download OpenAPI JSON</a></div>
  </section>
  <div class="section api-reference-controls" hidden>
    <label for="api-reference-search">Find an endpoint</label>
    <input type="search" id="api-reference-search" placeholder="Method, route or group" autocomplete="off">
    <div class="actions"><button type="button" class="button" data-api-action="expand">Expand all</button><button type="button" class="button" data-api-action="collapse">Collapse all</button></div>
    <p class="api-reference-muted" aria-live="polite" id="api-reference-results"></p>
  </div>
  {content}
  <div class="actions"><a class="button" href="/docs.html#public-api">Documentation Home</a></div>
</main>
<footer class="site-footer"><div class="footer-inner"><p>PluralBridge is an independent project by Needs of the Many.</p><p>PluralBridge is not affiliated with Simply Plural or Apparyllis.</p></div></footer>
<script src="/src/js/site-menu.js"></script>
<script src="/src/js/api-endpoint-table-toggle.js"></script>
</body>
</html>
'''


def render_api_markdown(spec):
    lines = ['# REST API Endpoint Reference', '', 'Generated from the PluralBridge OpenAPI contract.', '',
             'Refresh with `py -3 tools/update_api_reference.py` while the API is running.', '',
             'The [OpenAPI contract](pluralbridge-api.openapi.json) contains the declared schemas.', '',
             'Missing authentication metadata does not establish anonymous access.', '']
    for name, rows in operations(spec):
        lines += ['## ' + name, '', '| Method | Endpoint | Authentication | Summary |', '|---|---|---|---|']
        for method, path, _, op in rows:
            values = [method.upper(), '`' + path + '`', auth_label(spec, op), op.get('summary', '')]
            lines.append('| ' + ' | '.join(str(v).replace('|', '\\|').replace('\n', ' ') for v in values) + ' |')
        lines.append('')
    return '\n'.join(lines) + '\n'
