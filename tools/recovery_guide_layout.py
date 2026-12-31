"""Page-specific presentation for the Samsung Smart Switch recovery guide.

The existing Markdown renderer remains the source of all instructions and code.
This formatter only groups that renderer's output into the approved panels.
"""
import re


ICONS = {
    'database': '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    'info': '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    'clipboard': '<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 5h6"/>',
    'phone': '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    'folder-search': '<path d="M3 6h7l2 2h9v11H3Z"/><circle cx="13" cy="13" r="3"/><path d="m15 15 3 3"/>',
    'folder-plus': '<path d="M3 6h7l2 2h9v11H3Z"/><path d="M12 11v6m-3-3h6"/>',
    'copy': '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    'shield': '<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6Z"/><path d="m8 12 3 3 5-6"/>',
    'archive': '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M10 13h4"/>',
    'file-search': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><circle cx="11" cy="14" r="3"/><path d="m13 16 3 3"/>',
    'file-output': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6m-12 7h16m-4-4 4 4-4 4"/>',
    'file-json': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M10 10H9v3l-2 1 2 1v3h1m4-8h1v3l2 1-2 1v3h-1"/>',
    'file-plus': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6m-8 3v7m-3-3h6"/>',
    'file-check': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6m-12 7 3 3 5-6"/>',
    'list': '<path d="M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01"/>',
    'check': '<path d="m5 12 4 4L19 6"/>',
    'circle-check': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    'warning': '<path d="M10.3 4 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
    'chevron': '<path d="m9 6 6 6-6 6"/>',
}
STEP_ICONS = ('phone', 'folder-search', 'folder-plus', 'copy', 'shield', 'archive',
              'file-search', 'file-output', 'file-json', 'file-plus', 'file-check', 'list')


def icon(name, css='guide-icon'):
    return (f'<svg class="{css}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" '
            f'aria-hidden="true" focusable="false">{ICONS[name]}</svg>')


def panel(heading, heading_id, symbol, content):
    return (f'<section class="section guide-panel" aria-labelledby="{heading_id}">\n'
            f'<h2 class="guide-heading" id="{heading_id}">{icon(symbol)}<span>{heading}</span></h2>\n'
            f'{content}\n</section>')


def callout(symbol, label, content, kind):
    return (f'<div class="guide-callout guide-{kind}">\n'
            f'<div class="guide-callout-heading">{icon(symbol)}<strong>{label}</strong></div>\n'
            f'{content}\n</div>')


def step_body(content, number):
    # The renderer emits one paragraph for each standalone Markdown label.
    # Keep every code block and every output byte exactly as rendered.
    content = content.strip()
    expected = re.search(r'<p><strong>(Expected(?: on the confirmed Samsung Galaxy S24\+ recovery)?)</strong></p>', content)
    if not expected:
        raise ValueError(f'Recovery step {number} has no expected-result marker')
    before = content[:expected.start()].strip()
    result = content[expected.end():].strip()
    suffix = ''
    # Keep the stop condition visually separate from the verified result.
    if number == 5:
        warning = re.search(r'<p><strong>(If your header differs, stop before continuing\.)</strong></p>', result)
        if not warning:
            raise ValueError('Recovery step 5 is missing its header warning')
        suffix = callout('warning', warning.group(1), result[warning.end():].strip(), 'warning')
        result = result[:warning.start()].strip()
    elif number == 3:
        boundary = result.index('<p>If the folder already exists')
        suffix, result = result[boundary:], result[:boundary].strip()
    elif number == 12:
        boundary = result.index('<p>In the Samsung Galaxy S24+ system')
        suffix, result = result[boundary:], result[:boundary].strip()
    label = 'Expected result' if expected.group(1) == 'Expected' else expected.group(1)
    return '\n'.join(part for part in (before, callout('circle-check', label, result, 'expected'), suffix) if part)


def render_recovery_guide(body):
    """Format the known recovery document; fail visibly if its structure changes."""
    top = re.match(r'\A(<blockquote>.*?</blockquote>)\s*<h1 id="([^"]+)">(.*?)</h1>\s*', body, re.S)
    if not top:
        raise ValueError('Recovery guide attribution or title is missing')
    attribution, title_id, title = top.groups()
    title_main, title_sub = title.split(' — ', 1)
    # The old renderer treats the standalone markdown rule as a paragraph.
    body = re.sub(r'^<p>---</p>\s*', '', body[top.end():], flags=re.M)
    headings = list(re.finditer(r'<h2 id="([^"]+)">(.*?)</h2>', body, re.S))
    if len(headings) != 14 or [h.group(2) for h in headings[:2]] != ['Scope', 'Requirements']:
        raise ValueError('Expected scope, requirements and twelve recovery steps')
    sections = []
    for i, h in enumerate(headings):
        end = headings[i + 1].start() if i + 1 < len(headings) else len(body)
        sections.append((h.group(1), h.group(2), body[h.end():end].strip()))
    scope_id, scope_title, scope = sections[0]
    requirements_id, requirements_title, requirements = sections[1]
    warning = re.search(r'<blockquote>\s*<p><strong>Important:</strong>\s*(.*?)</p>\s*</blockquote>', requirements, re.S)
    if not warning:
        raise ValueError('Recovery guide preservation warning is missing')
    requirements = requirements[:warning.start()] + requirements[warning.end():]
    # The introductory paragraph is shown in the title panel, exactly once.
    first = re.match(r'<p>.*?</p>', scope, re.S)
    intro = first.group(0)
    scope = scope[first.end():].strip()
    scope = scope.replace('<ul>', '<ul class="guide-checklist">', 1).replace('<li>', f'<li>{icon("check")}<span>')
    scope = scope.replace('</li>', '</span></li>')
    # A single guide-specific article with sibling panels uses the site's shared colors.
    panels = [
        f'<section class="section guide-panel" aria-labelledby="{title_id}">\n'
        f'<h1 id="{title_id}" class="guide-heading">{icon("database")}<span>{title_main}</span></h1>\n'
        f'<p class="guide-subtitle">{title_sub}</p>\n{intro}\n'
        f'{callout("warning", "Important:", "<p>" + warning.group(1) + "</p>", "warning")}\n</section>',
        panel(scope_title, scope_id, 'info', scope),
        panel(requirements_title, requirements_id, 'clipboard', requirements.strip()),
    ]
    for number, (ident, label, content) in enumerate(sections[2:], 1):
        prefix = f'Step {number} — '
        if not label.startswith(prefix):
            raise ValueError(f'Unexpected recovery step heading: {label}')
        subtitle = label[len(prefix):]
        panels.append(
            f'<details class="section guide-step" id="{ident}">\n'
            f'<summary class="guide-step-summary">{icon(STEP_ICONS[number - 1])}'
            f'<span class="guide-step-copy"><span class="guide-step-number">Step {number}</span>'
            f'<span class="guide-step-subtitle">{subtitle}</span></span>{icon("chevron", "guide-chevron")}</summary>\n'
            f'<div class="guide-step-body">\n{step_body(content, number)}\n</div>\n</details>')
    attribution = re.sub(r'</?blockquote>', '', attribution).replace('<p></p>', '').strip()
    panels.append(panel('License and attribution', 'recovery-license', 'info', attribution))
    return '\n'.join(panels)
