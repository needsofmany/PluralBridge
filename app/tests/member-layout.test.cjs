const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const repo = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('Add Member policy controls and inheritance hints share one physical field per column', () => {
    const css = read('app/src/css/add-member-view.css');
    const js = read('app/src/js/add-member-view.js');
    const fields = [...js.matchAll(/<div class="policy-field">\s*<button[^>]*data-policy="(visibility|permission)"[^>]*>[\s\S]*?<\/button>\s*<p class="inheritance" data-hint="(visibility|permission)"><\/p>\s*<\/div>/g)];
    assert.deepEqual(fields.map(match => [match[1], match[2]]), [['visibility', 'visibility'], ['permission', 'permission']]);
    assert.doesNotMatch(js, /inheritance-grid/);
    assert.doesNotMatch(css, /inheritance-grid/);
    assert.match(css, /\.policy-grid\s*\{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);\s*column-gap: 14px;/);
    assert.match(css, /\.policy-field\s*\{[^}]*flex-direction: column;/);
    assert.match(css, /\.policy-note\s*\{[^}]*white-space: normal/);
    assert.match(css, /\.policy-field\s*\{[^}]*grid-row: span 4;\s*grid-template-rows: subgrid/);
    assert.match(css, /\.policy-field \.policy\s*\{[^}]*grid-row: span 3;\s*grid-template-rows: subgrid/);
    assert.match(js, /add-member-view\.css\?v=tree-expansion-1/);
});

test('More releases the selected Notes pane from the fixed grid without changing other tabs or editing dimensions', () => {
    const css = read('app/src/css/member-notes.css');
    const js = read('app/src/js/member-notes.js');
    assert.match(js, /classList\.toggle\("is-expanded",/);
    assert.match(css, /\.member-card-notes-pane\s*\{[^}]*contain: size;/);
    const active = '.member-card-notes-pane[aria-hidden="false"]:has(.notes-reading.is-expanded:not([hidden]))';
    const block = selector => {
        const start = css.indexOf(selector + ' {');
        assert.notEqual(start, -1, selector);
        return css.slice(start, css.indexOf('}', start));
    };
    assert.match(block(active), /contain: none;/);
    assert.match(block(active + ' .notes-component'), /position: relative;\s*inset: auto;/);
    assert.match(block(active + ' .notes-columns'), /height: auto;\s*grid-template-rows: auto;/);
    assert.match(block(active + ' .notes-panel'), /overflow: visible;/);
    assert.match(block('.member-card-notes-pane[aria-hidden="false"] .notes-reading.is-expanded:not([hidden])'), /flex: 0 0 auto;\s*overflow: visible;/);
    assert.match(css, /\.notes-component \.notes-reading\s*\{[^}]*max-height: 7\.5em;\s*overflow: hidden;/);
    assert.match(css, /\.notes-component \.notes-editor-host\s*\{[^}]*overflow: auto;/);
});

test('Add Member expansion button follows actual tree state after global and individual toggles', () => {
    const js = read('app/src/js/add-member-view.js');
    const css = read('app/src/css/add-member-view.css');
    assert.match(js, /class="expand-all"[^>]*aria-expanded="false"/);
    assert.match(css, /\.branch\[aria-expanded="true"\] svg, \.expand-all\[aria-expanded="true"\] svg\s*\{\s*transform: rotate\(90deg\);/);
    const section = (start, end) => {
        const from = js.indexOf(start), to = js.indexOf(end, from);
        assert.ok(from >= 0 && to > from, start);
        return js.slice(from, to);
    };
    class Node {
        constructor() { this.children = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; }
        setAttribute(key, value) { this.attrs[key] = value; }
        append(...nodes) { this.children.push(...nodes); nodes.forEach(node => node.parentElement = this); }
        replaceChildren() { this.children = []; }
        querySelector(selector) { return selector === 'span' ? (this.span ||= new Node()) : this.children.find(node => node.className === selector.slice(1)); }
        querySelectorAll() { return this.children.flatMap(row => row.children.filter(node => node.className === 'branch' && 'aria-expanded' in node.attrs)); }
        focus() {}
    }
    // Execute the production tree renderer and its event handler against a small DOM fixture.
    const setup = (rows, expanded) => {
        const nodes = Object.fromEntries(['.tree', '.save', '.expand-all'].map(key => [key, new Node()]));
        const find = selector => nodes[selector];
        const document = { createElement: () => new Node() };
        const listen = (node, event, callback) => { node[event] = callback; };
        const run = new Function('rows', 'expanded', 'find', 'document', 'listen', `
            const draft = {}, paths = {}, icon = () => '', submitting = false;
            const getDestination = () => null;
            ${section('    const byId =', '    const urls =')}
            ${section('    function paintTree()', '    function measureDescription()')}
            ${section('    listen(find(".expand-all"),', '    const color =')}
            paintTree();
        `);
        run(rows, new Set(expanded), find, document, listen);
        return { all: find('.expand-all'), tree: find('.tree') };
    };
    const rows = [{ id: 'a', name: 'A' }, { id: 'b', parentId: 'a', name: 'B' }, { id: 'c', parentId: 'b', name: 'C' }];
    const { all, tree } = setup(rows, ['a']);
    const check = (expanded, count) => {
        assert.equal(all.attrs['aria-expanded'], String(expanded));
        assert.equal(all.attrs['aria-label'], expanded ? 'Collapse all destinations' : 'Expand all destinations');
        assert.equal(tree.children.length, count);
    };
    check(false, 2);
    all.click(); check(true, 3);
    tree.querySelectorAll()[1].click(); check(false, 2);
    tree.querySelectorAll()[1].click(); check(true, 3);
    all.click(); check(false, 1);
    all.click(); check(true, 3);
    const leafOnly = setup([{ id: 'leaf', name: 'Leaf' }], []);
    leafOnly.all.click();
    assert.equal(leafOnly.all.attrs['aria-expanded'], 'false');
    assert.equal(leafOnly.tree.children.length, 1);
});

test('the Add Member view and both corrected stylesheets match the versions served by the API', () => {
    const served = 'api/PluralBridge.Api/PluralBridge.Api/wwwroot/app/css/';
    for (const file of ['add-member-view.css', 'member-notes.css']) {
        assert.equal(read('app/src/css/' + file), read(served + file));
    }
    assert.equal(read('app/src/js/add-member-view.js'), read('api/PluralBridge.Api/PluralBridge.Api/wwwroot/app/js/add-member-view.js'));
});
