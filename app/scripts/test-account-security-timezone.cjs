// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
// Run: node --test app/scripts/test-account-security-timezone.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const repo = path.resolve(__dirname, '../..');
const zoneSource = fs.readFileSync(path.join(repo, 'app/src/js/account-timezone.js'), 'utf8');
const securitySource = fs.readFileSync(path.join(repo, 'app/src/js/account-security.js'), 'utf8');
const shellSource = fs.readFileSync(path.join(repo, 'app/src/js/shell.js'), 'utf8');
const loaderSource = fs.readFileSync(path.join(repo, 'app/src/js/app.js'), 'utf8');
function timezone() {
    const window = { PluralBridge: {} };
    vm.runInNewContext(zoneSource, {window, Intl, Date, Number, Set});
    return window.PluralBridge.accountTimeZone;
}
function extractFunction(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `missing function ${name}`);
    const begin = source.indexOf('{', start);
    let depth = 0;
    for (let i = begin; i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`unbalanced function ${name}`);
}
function fixture() {
    const zone = timezone();
    function createElement(tag, className, content) {
        return {tag, className, textContent: content || '', isConnected: true, children: [],
            append(...nodes) {this.children.push(...nodes);}};
    }
    const sandbox = {window: {PluralBridge: {accountTimeZone: zone}}, createElement, Date, Number};
    vm.runInNewContext(extractFunction(securitySource, 'appendTimestamp'), sandbox);
    return {zone, appendTimestamp: sandbox.appendTimestamp, createElement};
}
const winter = new Date('2026-01-01T12:00:00Z');
const summer = new Date('2026-07-01T12:00:00Z');
test('shared timezone module is loaded and fed from saved account profile', () => {
    assert.ok(loaderSource.includes('"js/account-timezone.js"'));
    assert.match(shellSource, /accountTimeZone\.set\(account && account\.timeZoneId\)/);
});
test('both active sessions and login events use shared timestamp renderer', () => {
    assert.match(securitySource, /appendTimestamp\(activity, session\.lastActivityAtUtc\)/);
    assert.match(securitySource, /appendTimestamp\(timeCell, event\.createdAtUtc\)/);
    assert.doesNotMatch(securitySource, /activity\.slice\(11, 19\)/);
    assert.doesNotMatch(securitySource, /iso\.slice\(11, 19\)/);
});
test('UTC is the initial display timezone', () => {
    const zone = timezone();
    assert.equal(zone.get(), 'UTC');
    assert.deepEqual({...zone.formatParts(winter)}, {date:'2026-01-01',time:'12:00:00 UTC'});
});
test('Pacific winter timestamps display PST without changing original instant', () => {
    const zone = timezone(); zone.set('America/Los_Angeles');
    assert.deepEqual({...zone.formatParts(winter)}, {date:'2026-01-01',time:'04:00:00 PST'});
    assert.equal(winter.toISOString(),'2026-01-01T12:00:00.000Z');
});
test('Pacific summer timestamps display PDT', () => {
    const zone = timezone(); zone.set('America/Los_Angeles');
    assert.deepEqual({...zone.formatParts(summer)}, {date:'2026-07-01',time:'05:00:00 PDT'});
});
test('Eastern timezone conversion can change the calendar date', () => {
    const zone = timezone(); zone.set('America/New_York');
    assert.deepEqual({...zone.formatParts(new Date('2026-07-01T02:30:00Z'))},
        {date:'2026-06-30',time:'22:30:00 EDT'});
});
test('invalid timezone safely uses UTC', () => {
    const zone = timezone(); zone.set('Mars/Olympus');
    assert.equal(zone.get(), 'UTC');
});
test('invalid session timestamp displays Unknown', () => {
    const {appendTimestamp,createElement} = fixture();
    const cell = createElement('td',''); appendTimestamp(cell, 'not a date');
    assert.equal(cell.children[0].textContent, 'Unknown');
    assert.equal(cell.children[1].textContent, '');
});
test('missing login timestamp displays Unknown', () => {
    const {appendTimestamp,createElement} = fixture();
    const cell = createElement('td',''); appendTimestamp(cell, null);
    assert.equal(cell.children[0].textContent, 'Unknown');
});
test('session Last activity repaints on timezone preference change', () => {
    const {zone,appendTimestamp,createElement} = fixture();
    const cell=createElement('td','');appendTimestamp(cell,'2026-07-01T12:00:00Z');
    assert.equal(cell.children[1].textContent,'12:00:00 UTC');
    zone.set('America/Los_Angeles');
    assert.equal(cell.children[0].textContent,'2026-07-01');
    assert.equal(cell.children[1].textContent,'05:00:00 PDT');
});
test('login Time repaints when changing back to UTC', () => {
    const {zone,appendTimestamp,createElement} = fixture();
    zone.set('America/New_York');
    const cell=createElement('td','');appendTimestamp(cell,'2026-07-01T02:30:00Z');
    assert.equal(cell.children[0].textContent,'2026-06-30');
    zone.set('UTC');
    assert.equal(cell.children[0].textContent,'2026-07-01');
    assert.equal(cell.children[1].textContent,'02:30:00 UTC');
});
test('raw UTC events remain intact for sorting, paging and API requests', () => {
    assert.match(securitySource, /event\.createdAtUtc/);
    assert.match(securitySource, /lastActivityAtUtc: current\.lastActivityAtUtc/);
    assert.match(securitySource, /descending=\" \+ descending/);
    assert.match(securitySource, /const visible = records/);
});
