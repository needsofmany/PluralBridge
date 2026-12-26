// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
// Run: node --test app/scripts/test-account-timezone.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const repo = path.resolve(__dirname, '../..');
const moduleSource = fs.readFileSync(path.join(repo, 'app/src/js/account-timezone.js'), 'utf8');
const legacy = fs.readFileSync(path.join(repo, 'app/src/js/legacy-app.js'), 'utf8');
const shell = fs.readFileSync(path.join(repo, 'app/src/js/shell.js'), 'utf8');
const loader = fs.readFileSync(path.join(repo, 'app/src/js/app.js'), 'utf8');

function harness() {
    const window = { PluralBridge: {} };
    vm.runInNewContext(moduleSource, { window, Intl });
    return window.PluralBridge.accountTimeZone;
}
function functionFromSource(name) {
    const start = legacy.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `missing ${name}`);
    const brace = legacy.indexOf('{', start);
    let depth = 0, end = -1;
    for (let i = brace; i < legacy.length; i++) {
        if (legacy[i] === '{') depth++;
        if (legacy[i] === '}' && --depth === 0) { end = i + 1; break; }
    }
    assert.ok(end > brace);
    return legacy.slice(start, end);
}
function historyFunctions(timeZone) {
    const sandbox = { window: { PluralBridge: { accountTimeZone: timeZone } }, Date, Number };
    vm.runInNewContext([
        functionFromSource('formatImportBatchTime'),
        functionFromSource('getImportBatchSubtitle'),
        functionFromSource('formatFrontHistoryTime'),
        functionFromSource('getFrontHistoryTimeRange')
    ].join('\n'), sandbox);
    return sandbox;
}
const instant = '2026-07-01T12:00:00Z';

test('module loads before history code and account profile sets the timezone', () => {
    assert.ok(loader.indexOf('"js/account-timezone.js"') > loader.indexOf('"js/bootstrap.js"'));
    assert.ok(loader.indexOf('"js/account-timezone.js"') < loader.indexOf('"js/legacy-app.js"'));
    assert.match(shell, /accountTimeZone\.set\(account && account\.timeZoneId\)/);
});
test('defaults to UTC until the account profile loads', () => {
    const f = harness();
    assert.equal(f.get(), 'UTC');
    assert.equal(f.format(new Date(instant)), new Date(instant).toLocaleString(undefined, { timeZone: 'UTC' }));
});
test('fronting and import timestamps use the selected account timezone', () => {
    const f = harness();
    f.set('America/Los_Angeles');
    const h = historyFunctions(f);
    const expected = new Date(instant).toLocaleString(undefined, { timeZone: 'America/Los_Angeles' });
    assert.equal(h.formatImportBatchTime(instant), expected);
    assert.equal(h.formatFrontHistoryTime(instant), expected);
    assert.notEqual(expected, new Date(instant).toLocaleString(undefined, { timeZone: 'UTC' }));
});
test('summer and winter offsets follow daylight-saving transitions', () => {
    const f = harness(); f.set('America/Los_Angeles');
    const winter = new Date('2026-01-01T12:00:00Z');
    const summer = new Date('2026-07-01T12:00:00Z');
    assert.equal(f.format(winter), winter.toLocaleString(undefined, { timeZone: 'America/Los_Angeles' }));
    assert.equal(f.format(summer), summer.toLocaleString(undefined, { timeZone: 'America/Los_Angeles' }));
    assert.notEqual(f.format(winter), winter.toLocaleString(undefined, { timeZone: 'UTC' }));
    assert.notEqual(f.format(summer), summer.toLocaleString(undefined, { timeZone: 'UTC' }));
    const hour = date => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(date);
    assert.equal(hour(winter), '04');
    assert.equal(hour(summer), '05');
});
test('distinct account timezones produce distinct history times', () => {
    const f = harness(), h = historyFunctions(f);
    f.set('UTC'); const utc = h.formatImportBatchTime(instant);
    f.set('America/New_York'); const east = h.formatImportBatchTime(instant);
    f.set('Asia/Tokyo'); const japan = h.formatImportBatchTime(instant);
    assert.equal(new Set([utc, east, japan]).size, 3);
});
test('fronting intervals preserve live status and format both endpoints', () => {
    const f = harness(); f.set('America/Los_Angeles');
    const h = historyFunctions(f);
    const live = h.getFrontHistoryTimeRange({ startTimeMs: instant, isLive: true });
    assert.ok(live.endsWith(' – Live'));
    assert.ok(live.startsWith(h.formatFrontHistoryTime(instant)));
    const closed = h.getFrontHistoryTimeRange({ startTimeMs: instant, endTimeMs: '2026-07-01T13:00:00Z', isLive: false });
    assert.equal(closed, h.formatFrontHistoryTime(instant) + ' – ' + h.formatFrontHistoryTime('2026-07-01T13:00:00Z'));
});
test('import subtitles use converted completion and start timestamps', () => {
    const f = harness(); f.set('America/Denver');
    const h = historyFunctions(f);
    assert.ok(h.getImportBatchSubtitle({ sourceSystemCode: 'sp', importCompletedAtUtc: instant }).includes(h.formatImportBatchTime(instant)));
    assert.ok(h.getImportBatchSubtitle({ importStartedAtUtc: instant }).startsWith('started '));
});
test('invalid timestamps retain the established fallback behavior', () => {
    const h = historyFunctions(harness());
    assert.equal(h.formatImportBatchTime('not a date'), 'not a date');
    assert.equal(h.formatFrontHistoryTime('not a date'), '');
    assert.equal(h.formatFrontHistoryTime(null), '');
});
test('invalid timezone falls back safely to UTC', () => {
    const f = harness(); f.set('Invalid/Timezone');
    assert.equal(f.get(), 'UTC');
    f.set(null); assert.equal(f.get(), 'UTC');
});
test('existing history labels repaint when preference loads or changes', () => {
    const f = harness(), h = historyFunctions(f);
    const first = { isConnected: true, textContent: '' };
    const second = { isConnected: true, textContent: '' };
    f.bind(first, () => h.formatFrontHistoryTime(instant));
    f.bind(second, () => h.formatImportBatchTime(instant));
    const utc = first.textContent;
    f.set('America/Los_Angeles');
    assert.notEqual(first.textContent, utc);
    assert.equal(second.textContent, h.formatImportBatchTime(instant));
    f.set('UTC'); assert.equal(first.textContent, utc);
});
test('detached history labels are discarded during timezone changes', () => {
    const f = harness(); let called = 0;
    const label = { isConnected: false, textContent: '' };
    f.bind(label, () => { called++; return String(called); });
    f.set('America/Denver'); f.set('UTC');
    assert.equal(called, 1);
});
test('both history renderers register their labels with shared formatter', () => {
    assert.match(legacy, /accountTimeZone\.bind\(subtitle/);
    assert.match(legacy, /accountTimeZone\.bind\(timeRange/);
});
