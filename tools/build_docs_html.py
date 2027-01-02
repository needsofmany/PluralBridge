from pathlib import Path
from dataclasses import dataclass
from typing import Callable
import html
import re
import shutil
from recovery_guide_layout import render_recovery_guide
from preservation_guide_layout import render_preservation_guide

ROOT = Path(__file__).resolve().parents[1]
WEBSITE = ROOT / "website"
DOCS = WEBSITE / "docs"
DOCS_SOURCE = ROOT / "docs"

NAV = """<header class="site-header"></header>"""

@dataclass(frozen=True)
class DocumentLayout:
    article_class: str
    body_class: str
    stylesheet: str
    render: Callable[[str], tuple[str, str]]
    script: str = ""


DOCUMENT_LAYOUTS = {
    "recovery/SP data extraction instructions.html": DocumentLayout(
        article_class="recovery-guide",
        body_class="recovery-guide-page",
        stylesheet="/docs/recovery/recovery-guide.css",
        script="/docs/recovery/recovery-guide.js",
        render=lambda body: (render_recovery_guide(body), ""),
    ),
    "start-here/simply-plural-shutdown.html": DocumentLayout(
        article_class="preservation-guide",
        body_class="preservation-guide-page",
        stylesheet="/src/css/preservation-guide.css",
        render=render_preservation_guide,
    ),
}

def slugify(text):
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-") or "section"

def inline_markup(text):
    text = html.escape(text, quote=False)

    def image_repl(match):
        alt = html.escape(match.group(1), quote=True)
        src = match.group(2)
        if (
            src.endswith(".md")
            and not re.match(r"^[a-z]+://", src, re.IGNORECASE)
        ):
            src = src[:-3] + ".html"
        return f'<img src="{html.escape(src, quote=True)}" alt="{alt}">'

    def link_repl(match):
        label = match.group(1)
        href = match.group(2)
        if (
            href.endswith(".md")
            and not re.match(r"^[a-z]+://", href, re.IGNORECASE)
        ):
            href = href[:-3] + ".html"
        return f'<a href="{html.escape(href, quote=True)}">{label}</a>'

    text = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", image_repl, text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link_repl, text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", text)
    text = re.sub(r"`([^`]+)`", lambda m: "<code>" + m.group(1) + "</code>", text)
    return text

def markdown_to_html(markdown):
    lines = markdown.splitlines()
    out = []
    in_code = False
    code_lang = "text"
    code_lines = []
    ul_depth = 0
    ul_li_open = []
    in_ol = False
    in_table = False
    in_blockquote = False

    def split_table_row(line):
        cells = line.strip().strip("|").split("|")
        return [cell.strip() for cell in cells]

    def is_table_separator(line):
        cells = split_table_row(line)
        return bool(cells) and all(re.match(r"^:?-{3,}:?$", cell) for cell in cells)

    def close_lists():
        nonlocal ul_depth, ul_li_open, in_ol
        while ul_depth > 0:
            if ul_li_open and ul_li_open[-1]:
                out.append("</li>")
                ul_li_open[-1] = False
            out.append("</ul>")
            ul_depth -= 1
            if ul_li_open:
                ul_li_open.pop()
        if in_ol:
            out.append("</ol>")
            in_ol = False

    def close_table():
        nonlocal in_table
        if in_table:
            out.append("</tbody></table>")
            in_table = False

    def close_blockquote():
        nonlocal in_blockquote
        if in_blockquote:
            out.append("</blockquote>")
            in_blockquote = False

    def close_blocks():
        close_lists()
        close_table()
        close_blockquote()

    i = 0
    while i < len(lines):
        line = lines[i]
        next_line = lines[i + 1] if i + 1 < len(lines) else ""

        fence = re.match(r"^```(\w+)?\s*$", line)
        if fence:
            if in_code:
                out.append(
                    f'<pre><code class="language-{html.escape(code_lang)}">'
                    + html.escape("\n".join(code_lines))
                    + "</code></pre>"
                )
                in_code = False
                code_lang = "text"
                code_lines = []
            else:
                close_blocks()
                in_code = True
                code_lang = fence.group(1) or "text"
                code_lines = []
            i += 1
            continue

        if in_code:
            code_lines.append(line)
            i += 1
            continue

        if not line.strip():
            close_blocks()
            i += 1
            continue

        quote = re.match(r"^\s*>\s?(.*)$", line)
        if quote:
            close_lists()
            close_table()
            if not in_blockquote:
                out.append("<blockquote>")
                in_blockquote = True
            out.append("<p>" + inline_markup(quote.group(1)) + "</p>")
            i += 1
            continue

        if (
            "|" in line
            and line.strip().startswith("|")
            and line.strip().endswith("|")
            and is_table_separator(next_line)
        ):
            close_blocks()
            header_cells = split_table_row(line)
            out.append("<table><thead><tr>")
            for cell in header_cells:
                out.append("<th>" + inline_markup(cell) + "</th>")
            out.append("</tr></thead><tbody>")
            in_table = True
            i += 2
            continue

        if (
            in_table
            and "|" in line
            and line.strip().startswith("|")
            and line.strip().endswith("|")
        ):
            row_cells = split_table_row(line)
            out.append("<tr>")
            for cell in row_cells:
                out.append("<td>" + inline_markup(cell) + "</td>")
            out.append("</tr>")
            i += 1
            continue

        if in_table:
            close_table()

        heading = re.match(r"^(#{1,6})\s+(.*)$", line)
        if heading:
            close_blocks()
            level = len(heading.group(1))
            text = heading.group(2).strip()
            ident = slugify(text)
            out.append(f'<h{level} id="{ident}">{inline_markup(text)}</h{level}>')
            i += 1
            continue

        bullet = re.match(r"^(\s*)-\s+(.*)$", line)
        if bullet:
            close_table()
            close_blockquote()
            if in_ol:
                out.append("</ol>")
                in_ol = False

            indent = len(bullet.group(1).expandtabs(2))
            target_depth = (indent // 2) + 1
            if target_depth > ul_depth + 1:
                target_depth = ul_depth + 1

            while ul_depth < target_depth:
                out.append("<ul>")
                ul_depth += 1
                ul_li_open.append(False)
            while ul_depth > target_depth:
                if ul_li_open and ul_li_open[-1]:
                    out.append("</li>")
                    ul_li_open[-1] = False
                out.append("</ul>")
                ul_depth -= 1
                ul_li_open.pop()

            if ul_li_open and ul_li_open[-1]:
                out.append("</li>")
                ul_li_open[-1] = False

            out.append("<li>" + inline_markup(bullet.group(2)))
            ul_li_open[-1] = True
            i += 1
            continue

        numbered = re.match(r"^\s*\d+\.\s+(.*)$", line)
        if numbered:
            if ul_depth > 0:
                while ul_depth > 0:
                    if ul_li_open and ul_li_open[-1]:
                        out.append("</li>")
                        ul_li_open[-1] = False
                    out.append("</ul>")
                    ul_depth -= 1
                    ul_li_open.pop()
            if not in_ol:
                close_blocks()
                out.append("<ol>")
                in_ol = True
            out.append("<li>" + inline_markup(numbered.group(1)) + "</li>")
            i += 1
            continue

        close_blocks()
        out.append("<p>" + inline_markup(line) + "</p>")
        i += 1

    if in_code:
        out.append(
            f'<pre><code class="language-{html.escape(code_lang)}">'
            + html.escape("\n".join(code_lines))
            + "</code></pre>"
        )

    close_blocks()
    return "\n".join(out)

def page_title(markdown, fallback):
    for line in markdown.splitlines():
        m = re.match(r"^#\s+(.*)$", line)
        if m:
            return m.group(1).strip()
    return fallback

def write_html_page(title, body, html_path):
    if html_path.parent == DOCS / "developer-guide":
        from archived_reference_layout import FILES, render_archived_reference
        if html_path.name in FILES:
            html_path.parent.mkdir(parents=True, exist_ok=True)
            html_path.write_text(render_archived_reference(title, body, html_path.name), encoding="utf-8")
            return
    if html_path.parent == DOCS / "project":
        from project_documentation_layout import FILES, render_project_documentation
        if html_path.name in FILES:
            html_path.parent.mkdir(parents=True, exist_ok=True)
            html_path.write_text(render_project_documentation(title, body, html_path.name), encoding="utf-8")
            return
    if html_path == DOCS / "developer-guide" / "rest-api-with-token.html":
        import json as api_json
        from api_reference_layout import render_api_reference
        spec = api_json.loads(html_path.with_name("pluralbridge-api.openapi.json").read_text(encoding="utf-8"))
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_api_reference(spec), encoding="utf-8")
        return
    if html_path.parent == DOCS / "system-modeling":
        from system_modeling_notes_layout import NOTE_FILES, render_system_modeling_note
        if html_path.name in NOTE_FILES:
            html_path.parent.mkdir(parents=True, exist_ok=True)
            html_path.write_text(render_system_modeling_note(title, body, html_path.name), encoding="utf-8")
            return
    if html_path == DOCS / "system-modeling" / "README.html":
        from system_modeling_overview_layout import render_system_modeling_overview
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_system_modeling_overview(title, body), encoding="utf-8")
        return
    if html_path.parent == DOCS / "schema" and html_path.name in {
        "samsung-smart-switch-backup-layout.html",
        "samsung-smart-switch-photo-info-format.html",
        "samsung-smart-switch-sp-recovery.html",
    }:
        from mobile_recovery_reference_layout import render_mobile_reference
        html_path.parent.mkdir(parents=True, exist_ok=True)
        source = html_path.with_suffix(".md").read_text(encoding="utf-8")
        html_path.write_text(render_mobile_reference(title, source, markdown_to_html), encoding="utf-8")
        return
    if html_path == DOCS / "schema" / "pluralbridge-db-schema-format.html":
        from sql_schema_layout import render_sql_schema
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_sql_schema(title, body), encoding="utf-8")
        return
    from schema_reference_layout import REFERENCE_FILES, render_schema_reference
    if html_path.parent == DOCS / "schema" and html_path.name in REFERENCE_FILES:
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_schema_reference(title, body, html_path.name), encoding="utf-8")
        return
    if html_path == DOCS / "schema" / "README.html":
        from schema_overview_layout import render_schema_overview
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_schema_overview(title, body), encoding="utf-8")
        return
    html_path.parent.mkdir(parents=True, exist_ok=True)
    layout = DOCUMENT_LAYOUTS.get(html_path.relative_to(DOCS).as_posix())
    guide_stylesheet = ""
    guide_script = ""
    body_attributes = ""
    article_class = "card doc-page"
    footer = ""
    if layout:
        guide_stylesheet = f'<link rel="stylesheet" href="{layout.stylesheet}">\n'
        if layout.script:
            guide_script = f'<script src="{layout.script}"></script>\n'
        body_attributes = f' class="{layout.body_class}"'
        article_class = layout.article_class
        body, footer = layout.render(body)
    html_path.write_text(f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(title)} — PluralBridge Documentation</title>
  <meta name="description" content="{html.escape(title)}. PluralBridge documentation published by Needs of the Many.">
  <link rel="stylesheet" href="/src/css/style.css">
<link rel="stylesheet" href="/vendor/prism/prism.css">
<link rel="stylesheet" href="/vendor/prism/pluralbridge-code-theme.css">
{guide_stylesheet}</head>
<body{body_attributes}>
{NAV}
<main class="page">
  <article class="{article_class}">
{body}
  </article>
</main>
{footer}<script src="/vendor/prism/prism.js"></script>
<script src="/vendor/prism/prism-autoloader.js"></script>
<script src="/src/js/site-menu.js"></script>
<script src="/src/js/roadmap-accordion.js"></script>
<script src="/src/js/api-endpoint-table-toggle.js"></script>
<script>
if (window.Prism && window.Prism.plugins && window.Prism.plugins.autoloader) {{
    window.Prism.plugins.autoloader.languages_path = "/vendor/prism/components/";
}}
</script>
{guide_script}</body>
</html>
""", encoding="utf-8")

def render_page(md_path):
    markdown = md_path.read_text(encoding="utf-8")
    title = page_title(markdown, md_path.stem.replace("-", " ").title())
    body = markdown_to_html(markdown)
    html_path = md_path.with_suffix(".html")
    write_html_page(title, body, html_path)
    print(f"generated {html_path.relative_to(ROOT)}")

def render_external_page(source_md, target_html):
    if not source_md.exists():
        return
    markdown = source_md.read_text(encoding="utf-8")
    title = page_title(markdown, source_md.stem.replace("-", " ").title())
    body = markdown_to_html(markdown)
    write_html_page(title, body, target_html)
    print(f"generated {target_html.relative_to(ROOT)}")

def update_docs_index():
    path = WEBSITE / "docs.html"
    text = path.read_text(encoding="utf-8")

    def repl(match):
        href = match.group(1)
        if re.match(r"^[a-z]+://", href, re.IGNORECASE):
            return f'href="{href}"'
        if href.endswith(".md"):
            href = href[:-3] + ".html"
        return f'href="{href}"'

    text = re.sub(r'href="([^"]+)"', repl, text)
    path.write_text(text, encoding="utf-8")
    print("updated website/docs.html links")

def sync_public_docs_sources():
    sync_pairs = [
        (DOCS_SOURCE / "schema", DOCS / "schema"),
        (DOCS_SOURCE / "system-modeling", DOCS / "system-modeling"),
        (ROOT / "recovery", DOCS / "recovery"),
    ]

    copied = 0
    for source_dir, target_dir in sync_pairs:
        if not source_dir.exists():
            continue

        for source_file in source_dir.rglob("*"):
            if not source_file.is_file():
                continue

            rel = source_file.relative_to(source_dir)
            target_file = target_dir / rel
            target_file.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source_file, target_file)
            copied += 1

    for stale_path in [
        DOCS / "project" / "contributing.md",
        DOCS / "project" / "tag_tasks.md",
    ]:
        if stale_path.exists():
            stale_path.unlink()

    print(f"synced {copied} public docs files into website/docs")

def main():
    sync_public_docs_sources()
    for md_path in sorted(DOCS.rglob("*.md")):
        render_page(md_path)
    render_external_page(ROOT / "CONTRIBUTING.md", DOCS / "project" / "contributing.html")
    render_external_page(ROOT / "TAG_TASKS.md", DOCS / "project" / "tag_tasks.html")
    update_docs_index()

if __name__ == "__main__":
    main()
