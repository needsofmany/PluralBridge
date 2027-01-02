"""Refresh the website API catalog using a running development API or local OpenAPI file."""
import argparse
import json
from pathlib import Path
import sys
from urllib.parse import urlparse
from urllib.request import build_opener, HTTPRedirectHandler, Request

from api_reference_layout import METHODS, render_api_markdown, render_api_reference, operations

ROOT = Path(__file__).resolve().parents[1]
DOC_DIR = Path('website/docs/developer-guide')
JSON_PATH = DOC_DIR / 'pluralbridge-api.openapi.json'
MD_PATH = DOC_DIR / 'rest-api-with-token.md'
HTML_PATH = DOC_DIR / 'rest-api-with-token.html'
DEFAULT_URL = 'http://localhost:5148/swagger/v1/swagger.json'
LIMIT = 30 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('Swagger endpoint redirected. Provide its direct loopback URL or use --file.')


def load_source(url, filename):
    if filename:
        data = Path(filename).read_bytes()
    else:
        parsed = urlparse(url)
        if parsed.scheme not in ('http', 'https') or parsed.hostname not in ('localhost', '127.0.0.1', '::1') or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError('Use a direct loopback Swagger URL, or download the OpenAPI document and use --file.')
        try:
            with build_opener(NoRedirect()).open(Request(url, headers={'Accept': 'application/json'}), timeout=10) as response:
                data = response.read(LIMIT + 1)
        except Exception as error:
            raise RuntimeError(f'Cannot read the running API at {url}: {error}. Start the current development API or supply --file. No files changed.') from error
    if len(data) > LIMIT:
        raise ValueError('OpenAPI document exceeds the size limit.')
    try:
        return json.loads(data.decode('utf-8-sig'))
    except (UnicodeError, json.JSONDecodeError) as error:
        raise ValueError('The response is not an OpenAPI JSON document.') from error


def scrub(value, dictionary=False):
    """Omit server addresses, example/default values and internal extensions.

    Property names and response code keys are retained even if they match a
    metadata key. No API calls or real user records are involved.
    """
    if isinstance(value, list):
        return [scrub(item) for item in value]
    if not isinstance(value, dict):
        return value
    maps = {'properties', 'patternProperties', 'schemas', 'parameters', 'requestBodies', 'responses', 'headers', 'content', 'securitySchemes', 'links', 'dependentSchemas'}
    omit = {'servers', 'example', 'examples', 'default', 'externalDocs', 'x-internal', 'callbacks'}
    result = {}
    for key, child in value.items():
        if not dictionary and (key in omit or (key.startswith('x-') and key != 'x-ms-enum')):
            continue
        result[key] = scrub(child, dictionary=not dictionary and key in maps and isinstance(child, dict))
    return result


def normalize(raw):
    if not isinstance(raw, dict) or not str(raw.get('openapi', '')).startswith('3.') or not isinstance(raw.get('paths'), dict):
        raise ValueError('Expected an OpenAPI 3 JSON document with a paths object. No files changed.')
    paths = {}
    for path, item in raw['paths'].items():
        if not (path.lower() == '/api' or path.lower().startswith('/api/')) or not isinstance(item, dict) or item.get('x-internal') is True:
            continue
        methods = {method: scrub(item[method]) for method in METHODS if isinstance(item.get(method), dict) and item[method].get('x-internal') is not True}
        if methods:
            if item.get('parameters'):
                methods['parameters'] = scrub(item['parameters'])
            paths[path] = methods
    if not paths:
        raise ValueError('Swagger contains no public /api routes. Refusing to replace the reference.')
    info = raw.get('info', {})
    spec = {'openapi': raw['openapi'], 'info': {'title': info.get('title', 'PluralBridge API'), 'version': info.get('version', 'Unspecified')}, 'paths': paths}
    if 'security' in raw:
        spec['security'] = scrub(raw['security'])
    components = raw.get('components', {})
    # Retain the full schemas needed by the selected API operations, without
    # publishing unrelated browser/debug components or dumping JSON into HTML.
    included = {}

    def visit(node):
        if isinstance(node, list):
            for value in node:
                visit(value)
        elif isinstance(node, dict):
            ref = node.get('$ref')
            if isinstance(ref, str):
                if not ref.startswith('#/components/'):
                    raise ValueError(f'Unsupported OpenAPI reference: {ref}. No files changed.')
                parts = [part.replace('~1', '/').replace('~0', '~') for part in ref.split('/')[2:]]
                if len(parts) < 2:
                    raise ValueError(f'Invalid OpenAPI reference: {ref}')
                kind, name = parts[:2]
                bucket = included.setdefault(kind, {})
                if name not in bucket:
                    try:
                        bucket[name] = scrub(components[kind][name])
                    except KeyError as error:
                        raise ValueError(f'Unresolved OpenAPI reference: {ref}') from error
                    visit(bucket[name])
            for value in node.values():
                visit(value)

    visit(paths)
    security = [raw.get('security', [])]
    for item in paths.values():
        security.extend(op.get('security', []) for method, op in item.items() if method in METHODS)
    names = {name for requirements in security for requirement in requirements for name in requirement}
    for name in names:
        schemes = components.get('securitySchemes', {})
        if name not in schemes:
            raise ValueError(f'Undefined OpenAPI security scheme: {name}')
        included.setdefault('securitySchemes', {})[name] = scrub(schemes[name])
    if included:
        spec['components'] = included
    return spec


def generate(raw):
    spec = normalize(raw)
    snapshot = (json.dumps(spec, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode('utf-8')
    # Render the canonical serialized representation so offline regeneration
    # preserves the exact same section, schema-field and parameter ordering.
    spec = json.loads(snapshot)
    files = {
        JSON_PATH: snapshot,
        MD_PATH: render_api_markdown(spec).encode('utf-8'),
        HTML_PATH: render_api_reference(spec).encode('utf-8'),
    }
    # Parse the exact published snapshot to ensure an offline rebuild is identical.
    if render_api_reference(json.loads(snapshot)).encode('utf-8') != files[HTML_PATH]:
        raise RuntimeError('Offline API reference regeneration differs. No files changed.')
    return spec, files


def write_files(repo, files):
    originals = {path: (repo / path).read_bytes() if (repo / path).exists() else None for path in files}
    changed = []
    try:
        for path, data in files.items():
            old = originals[path]
            if old is not None and old.replace(b'\r\n', b'\n') == data.replace(b'\r\n', b'\n'):
                continue
            target = repo / path
            changed.append(path)
            target.write_bytes(data)
            if target.read_bytes() != data:
                raise RuntimeError(f'Write verification failed: {path}')
            print(f'Updated: {path.as_posix()}')
    except BaseException:
        for path in reversed(changed):
            dest = repo / path
            if originals[path] is None:
                dest.unlink(missing_ok=True)
            else:
                dest.write_bytes(originals[path])
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument('--url', default=DEFAULT_URL)
    source.add_argument('--file', type=Path)
    parser.add_argument('--check', action='store_true', help='Check whether the committed reference is current without writing it.')
    args = parser.parse_args()
    spec, files = generate(load_source(args.url, args.file))
    if args.check:
        stale = [path for path, data in files.items() if not (ROOT / path).is_file() or (ROOT / path).read_bytes().replace(b'\r\n', b'\n') != data]
        if stale:
            raise RuntimeError('API reference is out of date: ' + ', '.join(str(path) for path in stale))
    else:
        write_files(ROOT, files)
    groups = operations(spec)
    print(f'API reference verified: {sum(len(rows) for _, rows in groups)} endpoints in {len(groups)} groups.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        sys.exit(str(error))
