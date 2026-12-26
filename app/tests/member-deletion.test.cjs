const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '../src/js', name), 'utf8');
const event = { preventDefault() {}, stopPropagation() {} };

test('DELETE sends the account and captured anchor and requires HTTP 204', async () => {
    let request;
    const window = {};
    vm.runInNewContext(source('api-client.js'), { window, fetch: async (url, options) => {
        request = { url, options }; return { status: 204 };
    }});
    const body = { accountId: 'a', anchorObjectType: 'group', anchorObjectId: 'g', branch: 'group:g' };
    assert.equal(await window.PluralBridge.apiClient.deleteAnchorMember('m', body), true);
    assert.equal(request.url, '/api/me/anchor-members/m');
    assert.equal(request.options.method, 'DELETE');
    assert.equal(request.options.credentials, 'same-origin');
    assert.deepEqual(JSON.parse(request.options.body), body);
});

test('HTTP errors retain the server explanation; network failure is unconfirmed', async () => {
    const window = {};
    let response = async () => ({ status: 403, text: async () => '{"error":"Forbidden"}' });
    vm.runInNewContext(source('api-client.js'), { window, fetch: (...args) => response(...args) });
    const client = window.PluralBridge.apiClient;
    await assert.rejects(client.deleteAnchorMember('m', {}), /Forbidden/);
    response = async () => { throw new Error('Network failure'); };
    await assert.rejects(client.deleteAnchorMember('m', {}), /could not be confirmed/);
});

function deletionUi() {
    const window = {};
    const document = { createElement(tag) {
        const classes = new Set();
        const element = { tag, value: '', disabled: false, children: [], listeners: {}, open: false,
            setAttribute() {}, appendChild(child) { this.children.push(child); child.parent = this; },
            classList: { add: x => classes.add(x), remove: x => classes.delete(x) },
            addEventListener(name, fn) { this.listeners[name] = fn; },
            querySelector(selector) {
                const match = item => selector.startsWith('.') ? item.className === selector.slice(1) : item.tag === selector;
                for (const child of this.children) {
                    if (match(child)) return child;
                    const result = child.querySelector(selector); if (result) return result;
                }
                return null;
            },
            showModal() { this.open = true; },
            close() { this.open = false; if (this.listeners.close) this.listeners.close(event); },
            remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
        };
        return element;
    }};
    document.body = document.createElement('body');
    vm.runInNewContext(source('member-card.js'), { window, document });
    const memberDelete = window.PluralBridge.memberDelete;
    function current() {
        const dialog = document.body.querySelector('dialog');
        assert.ok(dialog?.open);
        return { dialog, input: dialog.querySelector('input'), apply: dialog.querySelector('.member-settings-delete-apply'),
            status: dialog.querySelector('.member-form-status') };
    }
    return { memberDelete, document, current };
}

function dangerZone(callback) {
    const ui = deletionUi();
    ui.memberDelete.openDialog({ nodeLabel: 'Member: Test' }, null, callback);
    return ui.current();
}

test('confirmation requires exact DELETE and suppresses repeated submissions', async () => {
    let release, count = 0;
    const { dialog, input, apply, status } = dangerZone(() => {
        count++; return new Promise(resolve => { release = resolve; });
    });
    assert.equal(apply.disabled, true);
    input.value = 'delete'; input.listeners.input(event);
    await apply.listeners.click(event); assert.equal(count, 0);
    input.value = 'DELETE'; input.listeners.input(event); assert.equal(apply.disabled, false);
    const pending = apply.listeners.click(event);
    await apply.listeners.click(event); assert.equal(count, 1); assert.equal(apply.disabled, true);
    release(true); await pending;
    assert.equal(status.textContent, 'Member deleted.'); assert.equal(dialog.open, false);
    assert.equal(apply.disabled, true);
});

test('Settings contains only a red launcher and opens the same confirmation dialog as the tree', async () => {
    const ui = deletionUi(); let deletes = 0;
    const settings = ui.memberDelete.createDangerZone(() => 'Test', async () => { deletes++; return true; });
    const launcher = settings.querySelector('.member-settings-delete-button');
    assert.ok(launcher); assert.equal(launcher.textContent, 'Delete Member');
    assert.equal(settings.querySelector('input'), null);
    assert.equal(ui.document.body.querySelector('dialog'), null);
    launcher.listeners.click(event);
    const { dialog, input, apply } = ui.current();
    assert.equal(deletes, 0);
    assert.equal(dialog.querySelector('.member-delete-dialog-title').textContent, 'Delete member: Test');
    input.value = 'DELETE'; input.listeners.input(event);
    await apply.listeners.click(event);
    assert.equal(deletes, 1); assert.equal(dialog.open, false);
});

test('deletion failure keeps the confirmation and shows the error', async () => {
    const { dialog, input, apply, status } = dangerZone(async () => { throw new Error('Forbidden'); });
    input.value = 'DELETE'; input.listeners.input(event);
    await apply.listeners.click(event);
    assert.equal(status.textContent, 'Forbidden'); assert.equal(apply.disabled, false);
    assert.equal(input.disabled, false); assert.equal(dialog.open, true);
});

test('navigator uses the captured anchor and refreshes only after a confirmed delete', async () => {
    const nav = source('navigator.js');
    const start = nav.indexOf('    async function deleteMemberAtAnchor(');
    const end = nav.indexOf('    /**\n     * Appends one member card.', start);
    assert.ok(start >= 0 && end > start);
    let calls = 0, refreshes = 0, blocked = false;
    const accountId = 'a', anchor = { objectType: 'group', objectId: 'g', pathKey: 'anchor' };
    const tools = { databaseWritesDisabled: true };
    const context = { window: { PluralBridge: { developerTools: tools,
        memberChanges: { blocks: () => blocked }, apiClient: { deleteAnchorMember: async (member, body) => {
            assert.equal(member, 'm'); assert.equal(body.accountId, accountId);
            assert.equal(body.anchorObjectType, 'group'); assert.equal(body.anchorObjectId, 'g');
            assert.equal(body.branch, 'group:g'); calls++; return true;
        }} } }, getAccountId: () => accountId, isSelectable: () => true, selectedPathKey: 'selected',
        refresh: p => { assert.equal(p, 'selected'); refreshes++; }, console };
    vm.runInNewContext(nav.slice(start, end), context);
    const invoke = () => context.deleteMemberAtAnchor(accountId, 'm', anchor, 'group:g');
    await assert.rejects(invoke(), /writes are disabled/); assert.equal(calls, 0);
    tools.databaseWritesDisabled = false; blocked = true;
    await assert.rejects(invoke(), /unsaved member changes/); assert.equal(calls, 0);
    blocked = false; assert.equal(await invoke(), true); assert.equal(calls, 1); assert.equal(refreshes, 1);
    assert.match(nav, /deleteMemberAtAnchor\(renderedAccountId, id, row, deleteBranch\)/);
    assert.match(nav, /deleteMemberAtAnchor\(deleteAccountId, row\.objectId, deleteAnchor, deleteBranch\)/);
});
