// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = process.env.PB_VISIBILITY_SOURCE_DIR || path.join(__dirname, "../src/js");
const read = name => fs.readFileSync(path.join(source, name), "utf8");
const names = ["Not set", "Inherit", "Explicit", "Only you", "Trusted friends", "All friends", "Selected people", "Archive", "Restore"];
const fields = names.map((fieldName, i) => ({ customFieldId: String(i), customFieldTypeCode: 3, fieldName, rank: i + 1, accountId: null, objectId: null, objectType: null }));
const scoped = { customFieldId: "scope-guid", customFieldTypeCode: 3, fieldName: "Private group", rank: 0, accountId: "account", objectId: "object", objectType: "group" };
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));

function createModule(fetchJson) {
    const document = { activeElement: null, addEventListener() {}, removeEventListener() {} };
    class Element {
        constructor() {
            this.children = []; this.dataset = {}; this.style = {}; this.attrs = {}; this.events = {};
            this.hidden = false; this.isConnected = true; this.offsetWidth = 160; this.offsetHeight = 20;
            this.classList = { add() {}, toggle() {} };
        }
        setAttribute(k, v) { this.attrs[k] = String(v); }
        getAttribute(k) { return this.attrs[k] ?? null; }
        appendChild(child) { this.children.push(child); return child; }
        replaceChildren(...children) { this.children = children; }
        addEventListener(k, callback) { this.events[k] = callback; }
        getBoundingClientRect() { return { left: 20, top: 20, bottom: 50, width: 180 }; }
        focus() { document.activeElement = this; }
        contains(node) { return this === node || this.children.some(child => child.contains(node)); }
        closest() { return this; }
    }
    document.createElement = document.createElementNS = () => new Element();
    const window = { PluralBridge: { apiClient: { fetchJson } }, innerWidth: 800, innerHeight: 600 };
    vm.runInNewContext(read("policy-dropdown.js"), { window, document, URLSearchParams, console });
    return { api: window.PluralBridge.policyDropdown, document };
}
const noFetch = () => { throw Error("Unexpected fetch"); };

test("global definitions preserve existing visibility IDs, order and disabled Selected people", () => {
    const {api} = createModule(noFetch);
    const choices = clone(api.visibilityChoicesFromDefinitions(fields, true));
    assert.deepEqual(choices.map(x => x.id), ["", "inherit", "1", "2", "3", "4"]);
    assert.equal(choices[5].disabled, true);
    assert.deepEqual(choices.map(x => x.label), ["Not set", "Inherit", "Only you", "Trusted friends", "All friends", "Selected people"]);
});
test("creation menus omit Not set, internal Explicit and archive commands", () => {
    const {api} = createModule(noFetch);
    assert.deepEqual(clone(api.visibilityChoicesFromDefinitions(fields, false)).map(x => x.id), ["inherit","1","2","3","4"]);
});
test("member commands are mutually exclusive and come from returned definitions", () => {
    const {api} = createModule(noFetch);
    const select = action => clone(api.visibilityChoicesFromDefinitions(fields, true, action));
    assert.equal(select("archive").at(-1).action, "archive");
    assert.equal(select("restore").at(-1).action, "restore");
    assert.equal(select("archive").filter(x => x.action).length, 1);
    assert.equal(select("restore").filter(x => x.action).length, 1);
    assert.equal(api.visibilityChoicesFromDefinitions(fields.filter(x => x.fieldName !== "Archive"), true, "archive").some(x => x.action), false);
});
test("object-specific definitions preserve server order and remain disabled until persistence supports them", () => {
    const {api} = createModule(noFetch);
    const choices = clone(api.visibilityChoicesFromDefinitions([scoped, ...fields], true));
    assert.equal(choices[0].id, "custom:scope-guid");
    assert.equal(choices[0].label, "Private group");
    assert.equal(choices[0].disabled, true);
    const sameName = { ...scoped, fieldName: "Only you" };
    assert.equal(api.visibilityChoicesFromDefinitions([sameName], true)[0].disabled, true);
});
test("visibility choices do not invent absent globals or mix field types", () => {
    const {api} = createModule(noFetch);
    const choices = clone(api.visibilityChoicesFromDefinitions([fields[4], {...fields[3], customFieldTypeCode: 4}], true));
    assert.deepEqual(choices.map(x => x.id), ["2"]);
});
test("endpoint sends selected object scope, omits account ID and supports account/global view", async () => {
    const calls = [];
    const {api} = createModule(async (url, options) => { calls.push([url, options.signal]); return {customFields: fields}; });
    const controller = new AbortController();
    for (const kind of ["member", "system", "group", "place"])
        await api.loadVisibilityChoices({objectType:kind, objectId:"object"}, true, null, controller.signal);
    await api.loadVisibilityChoices({objectType:"account", objectId:"account"}, true);
    assert.equal(calls.length, 5);
    for (let i = 0; i < 4; i++) {
        const parsed = new URL(calls[i][0], "https://test.local");
        assert.equal(parsed.pathname, "/api/me/custom-fields");
        assert.equal(parsed.searchParams.get("customFieldTypeCode"), "3");
        assert.equal(parsed.searchParams.get("objectType"), ["member","system","group","place"][i]);
        assert.equal(parsed.searchParams.get("objectId"), "object");
        assert.equal(parsed.searchParams.has("accountId"), false);
        assert.equal(calls[i][1], controller.signal);
    }
    assert.equal(calls[4][0], "/api/me/custom-fields?customFieldTypeCode=3");
});
test("malformed or failed API response never falls back to selectable hardcoded choices", async () => {
    await assert.rejects(createModule(async () => ({})).api.loadVisibilityChoices(null,true), /unavailable/);
    await assert.rejects(createModule(async () => { throw Error("403"); }).api.loadVisibilityChoices(null,true), /403/);
});
test("permissions retain their existing choices", () => {
    const {api} = createModule(noFetch);
    assert.deepEqual(clone(api.policyChoices("permission", true)).map(x => x.id), ["","inherit","viewer","editor","manager","owner"]);
});
test("shared dropdown loads on open, selects live choice, and ignores stale closed request", async () => {
    const pending = [];
    const {api} = createModule(noFetch);
    let value = "inherit";
    const control = api.createPolicyDropdown({
        choices: api.policyChoices("visibility",true), getValue: () => value, setValue: v => {value=v;},
        loadChoices: () => new Promise(resolve => pending.push(resolve))
    });
    const [button,list] = control.root.children;
    const event = {preventDefault(){},stopPropagation(){}};
    button.events.click(event); await tick();
    assert.equal(pending.length,1);
    assert.equal(list.children[0].getAttribute("aria-disabled"),"true");
    control.close();
    button.events.click(event); await tick();
    assert.equal(pending.length,2);
    pending[0]([{id:"stale",label:"stale"}]); await tick();
    assert.equal(list.children[0].dataset.policyId,"__loading");
    pending[1]([{id:"2",label:"From database",icon:"trusted",disabled:false}]); await tick();
    assert.equal(list.children.length,1);
    assert.equal(list.children[0].dataset.policyId,"2");
    list.events.click({...event,target:list.children[0]});
    assert.equal(value,"2"); assert.equal(list.hidden,true);
});
test("shared dropdown reports error and does not expose fallback choices", async () => {
    const {api} = createModule(noFetch);
    const control = api.createPolicyDropdown({choices: api.policyChoices("visibility",true),
        getValue: () => "inherit", loadChoices: async () => {throw Error("offline");}});
    const [button,list] = control.root.children;
    button.events.click({preventDefault(){},stopPropagation(){}});
    await tick();
    assert.equal(list.children.length,1);
    assert.equal(list.children[0].dataset.policyId,"__error");
    assert.equal(list.children[0].getAttribute("aria-disabled"),"true");
});
test("all four production menu paths use the scoped loader", () => {
    assert.match(read("member-card.js"), /loadVisibilityChoices\(scope, true, action\)/);
    assert.match(read("add-member-dialog.js"), /loadVisibilityChoices\(byPath\.get\(destinationId\), false, null, controller\.signal\)/);
    assert.match(read("add-member-view.js"), /options\.loadVisibilityChoices\(destinationId\)/);
    assert.match(read("add-object-dialog.js"), /loadVisibilityChoices\(selectedRow, editing, null, signal\)/);
    assert.match(read("relationship-dialog.js"), /loadVisibilityChoices\(state\.source, tab === "myself", null, signal\)/);
});
