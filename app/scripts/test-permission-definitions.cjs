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


const permissionNames = ["Not set","Inherit","Explicit","Viewer","Editor","Manager","Owner"];
const permissions = permissionNames.map((fieldName,i)=>({customFieldId:"p"+i,customFieldTypeCode:4,fieldName,rank:i+1,accountId:null,objectId:null,objectType:null}));
const scopedPermission={customFieldId:"scope-permission",customFieldTypeCode:4,fieldName:"Custom permission",rank:0,accountId:"account",objectId:"object",objectType:"group"};
test("permission globals preserve existing save codes, labels, and database order",()=>{
    const {api}=createModule(noFetch);
    const result=clone(api.permissionChoicesFromDefinitions(permissions,true));
    assert.deepEqual(result.map(x=>x.id),["","inherit","viewer","editor","manager","owner"]);
    assert.deepEqual(result.map(x=>x.label),["Not set","Inherit","Viewer","Editor","Manager","Owner"]);
    assert.ok(result.every(x=>!x.disabled));
    assert.deepEqual(clone(api.permissionChoicesFromDefinitions([...permissions].reverse(),true)).map(x=>x.id),["owner","manager","editor","viewer","inherit",""]);
});
test("create menus omit Not set and internal Explicit",()=>{
    const {api}=createModule(noFetch);
    assert.deepEqual(clone(api.permissionChoicesFromDefinitions(permissions,false)).map(x=>x.id),["inherit","viewer","editor","manager","owner"]);
});
test("scoped permissions appear in rank order and cannot bypass current validation",()=>{
    const {api}=createModule(noFetch);
    const result=clone(api.permissionChoicesFromDefinitions([scopedPermission,...permissions,{...scopedPermission,fieldName:"Owner",customFieldId:"other"}],true));
    assert.equal(result[0].id,"custom:scope-permission");assert.equal(result[0].disabled,true);
    assert.equal(result.at(-1).id,"custom:other");assert.equal(result.at(-1).disabled,true);
    assert.equal(result.find(x=>x.id==="owner").disabled,false);
});
test("permission definitions exclude other types and never invent absent globals",()=>{
    const {api}=createModule(noFetch);
    assert.deepEqual(clone(api.permissionChoicesFromDefinitions([fields[0],permissions[4],permissions[2]],true)).map(x=>x.id),["editor"]);
});
test("scoped API calls use field type 4, selected object, cancellation and no client account ID",async()=>{
    const calls=[];
    const {api}=createModule(async(url,options)=>{calls.push([url,options.signal]);return {customFields:permissions};});
    const signal=new AbortController().signal;
    for(const objectType of ["member","system","group","place"]){
        await api.loadPermissionChoices({objectType,objectId:"object"},true,signal);
    }
    await api.loadPermissionChoices({objectType:"account",objectId:"account"},false,signal);
    for(let i=0;i<4;i++){
        const u=new URL(calls[i][0],"https://test.local");
        assert.equal(u.pathname,"/api/me/custom-fields");
        assert.equal(u.searchParams.get("customFieldTypeCode"),"4");
        assert.equal(u.searchParams.get("objectType"),["member","system","group","place"][i]);
        assert.equal(u.searchParams.get("objectId"),"object");
        assert.equal(u.searchParams.has("accountId"),false);
        assert.equal(calls[i][1],signal);
    }
    assert.equal(calls[4][0],"/api/me/custom-fields?customFieldTypeCode=4");
});
test("permission API errors and malformed responses are rejected",async()=>{
    await assert.rejects(createModule(async()=>({})).api.loadPermissionChoices(null,true),/unavailable/);
    await assert.rejects(createModule(async()=>{throw Error("403");}).api.loadPermissionChoices(null,true),/403/);
});
const event={preventDefault(){},stopPropagation(){}};
test("live permission dropdown selects existing save code and rejects disabled scoped item",async()=>{
    let selected="inherit";const saved=[];
    const {api}=createModule(async()=>({customFields:[scopedPermission,...permissions]}));
    const control=api.createPolicyDropdown({choices:api.policyChoices("permission",true),
        definitionName:"permissions",getValue:()=>selected,setValue:v=>{saved.push(v);selected=v;},
        loadChoices:()=>api.loadPermissionChoices({objectType:"group",objectId:"object"},true)});
    const [button,list]=control.root.children;
    button.events.click(event);
    assert.equal(list.children[0].children[1].textContent,"Loading permissions…");
    await tick();
    assert.equal(list.children[0].getAttribute("aria-disabled"),"true");
    list.events.click({...event,target:list.children[0]});
    assert.deepEqual(saved,[]);
    button.events.click(event);await tick();
    const editor=list.children.find(x=>x.dataset.policyId==="editor");
    list.events.click({...event,target:editor});
    assert.deepEqual(saved,["editor"]);assert.equal(selected,"editor");assert.equal(list.hidden,true);
});
test("closed permission request is ignored and reopening fetches current scope",async()=>{
    const pending=[];let scope="old";const calls=[];
    const {api}=createModule((url)=>{calls.push(url);return new Promise(resolve=>pending.push(resolve));});
    const control=api.createPolicyDropdown({choices:api.policyChoices("permission",true),
        definitionName:"permissions",getValue:()=>"inherit",loadChoices:()=>api.loadPermissionChoices({objectId:scope,objectType:"group"},true)});
    const [button,list]=control.root.children;
    button.events.click(event);await tick();control.close();scope="new";
    button.events.click(event);await tick();assert.equal(calls.length,2);
    assert.match(calls[1],/objectId=new/);
    pending[0]({customFields:[permissions[6]]});await tick();
    assert.equal(list.children[0].dataset.policyId,"__loading");
    pending[1]({customFields:[permissions[3]]});await tick();
    assert.deepEqual(list.children.map(x=>x.dataset.policyId),["viewer"]);
});
test("empty and failed live permission reads expose only disabled status",async()=>{
    for(const fail of [false,true]){
        const {api}=createModule(async()=>{if(fail)throw Error("offline");return {customFields:[]};});
        const control=api.createPolicyDropdown({choices:api.policyChoices("permission",true),definitionName:"permissions",
            getValue:()=>"owner",loadChoices:()=>api.loadPermissionChoices(null,true),setValue:()=>{throw Error("Unexpected save");}});
        const [button,list]=control.root.children;
        button.events.click(event);await tick();
        assert.equal(list.children.length,1);assert.equal(list.children[0].getAttribute("aria-disabled"),"true");
        assert.equal(list.children[0].dataset.policyId,fail?"__error":"__empty");
        assert.match(list.children[0].children[1].textContent,/permissions/);
        list.events.click({...event,target:list.children[0]});
    }
});
test("Add Member dialog passes the currently selected destination to the real type 4 loader",async()=>{
    const calls=[];const {api}=createModule(async(url)=>{calls.push(url);return {customFields:permissions};});
    const rows=[{pathKey:"g",objectId:"group-guid",objectType:"group"},{pathKey:"p",objectId:"place-guid",objectType:"place"}];
    let opts;
    const host={readMapSnapshot:()=>({rows,accountId:"account"}),currentAccountId:()=>"account",containingAnchor:()=>rows[0],
        setOpener(){},setController(){},destinationDisplayName:r=>r.pathKey,isModeDestination:r=>!!r,
        createTreeExpansion:()=>({structureOpen:{}}),policyChoices:api.policyChoices};
    const window={PluralBridge:{policyDropdown:api,addMemberView:{open:async o=>{opts=o;}}}};
    vm.runInNewContext(read("add-member-dialog.js"),{window,document:{documentElement:{dataset:{theme:"light"}}},AbortController,console});
    await window.PluralBridge.addMemberDialog.present(host,null);
    for(const id of ["g","p"]){
        const items=await opts.loadPermissionChoices(id);
        assert.deepEqual(clone(items).map(x=>x.value),["inherit","viewer","editor","manager","owner"]);
    }
    assert.match(calls[0],/objectId=group-guid&objectType=group/);
    assert.match(calls[1],/objectId=place-guid&objectType=place/);
});
test("member card, add/edit anchor and both relationship tabs use scoped type 4 menus",()=>{
    assert.match(read("member-card.js"),/loadPermissionChoices\(\s*\{ objectType: "member", objectId: getMemberIdForSave\(\) \}, true\)/);
    assert.match(read("add-object-dialog.js"),/loadPermissionChoices\(selectedRow, editing, signal\)/);
    assert.match(read("add-object-dialog.js"),/visibilityMenu\.close\(\);\s*permissionMenu\.close\(\);/);
    assert.match(read("relationship-dialog.js"),/for \(const tab of \["myself", "another"\]\)/);
    assert.match(read("relationship-dialog.js"),/loadPermissionChoices\(state\.source, tab === "myself", signal\)/);
    assert.match(read("relationship-dialog.js"),/case "source":[\s\S]*?closeMenus\(\);\s*state\.source = action\.row/);
    assert.match(read("add-member-view.js"),/options\.loadPermissionChoices\(destinationId\)/);
    assert.match(read("add-member-view.js"),/draft\.destinationId === destinationId && ensureCurrent\(\)/);
});
