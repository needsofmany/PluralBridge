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
const memberSource = read("member-card.js");
const fields = ["Not set","Inherit","Explicit","Only you","Trusted friends","All friends","Selected people","Archive","Restore"].map((fieldName,i) => ({
    customFieldId: String(i), customFieldTypeCode: 3, fieldName, rank: i+1, accountId: null, objectId:null, objectType:null
}));
function section(first,last) {
    const start = memberSource.indexOf("    function " + first + "(");
    const end = memberSource.indexOf("    function " + last + "(", start+1);
    assert.ok(start >= 0 && end > start, "Missing real member-card functions: " + first);
    return memberSource.slice(start,end);
}
const code = [
    section("legacyVisibilityChoices","focusSharingSelection"),
    section("chooseSharing","enabledSharingIndex"),
    section("paintArchiveState","paintPreviewControls")
].join("\n");
const tick = () => new Promise(resolve => setImmediate(resolve));
const clone = value => JSON.parse(JSON.stringify(value));
class Element {
    constructor() {
        this.children=[]; this.dataset={}; this.attrs={}; this.style={};
        this.hidden=false; this.isConnected=true; this.offsetWidth=180; this.offsetHeight=150;
        const classes = new Set();
        this.classList={add:k=>classes.add(k),toggle:(k,v)=>v?classes.add(k):classes.delete(k),contains:k=>classes.has(k)};
    }
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k]??null;}
    removeAttribute(k){delete this.attrs[k];}
    replaceChildren(...children){this.children=children;}
    appendChild(child){this.children.push(child);return child;}
    getBoundingClientRect(){return {left:20,top:20,bottom:50};}
    focus(){}
}
function harness(archived=false, config={}) {
    const calls=[], requests=[], published=[], statuses=[];
    const window={innerWidth:800,innerHeight:600,PluralBridge:{apiClient:{
        fetchJson:async url=>{
            requests.push(url);
            if(config.fetchError)throw Error("Unavailable");
            return {customFields:config.fields??fields};
        }
    }}};
    const document={createElement:()=>new Element(),addEventListener(){},removeEventListener(){}};
    const ctx=vm.createContext({
        window,document,URLSearchParams,console,
        sharingOptions:[],sharingList:new Element(),sharingButton:new Element(),cardDetails:new Element(),
        archiveIndicator:new Element(),member:{isArchived:archived},draftValues:{visibilityKnown:true,visibilityTypeId:2,visibilityInherit:false},
        isArchived:archived,archiveBusy:false,isSaving:false,allowProfileEditing:config.editable!==false,
        frontingRequest:false,notesView:null,activeEdit:false,
        options:{setMemberArchive:async next=>{calls.push(next);return config.persist?config.persist(next):next;}},
        getMemberIdForSave:()=>"member-guid",memberEditingAllowed:()=>!ctx.isArchived&&ctx.allowProfileEditing,
        cardIsDirty:()=>!!config.dirty,updateCardEditability(){},focusSharingSelection(){},
        sharingOutlineIcon:()=>new Element(),resolvedVisibilityText:()=>"",
        setProfileStatus:(...args)=>statuses.push(args),
        changeTracking:()=>({publishShared:(id,value)=>published.push([id,clone(value)])}),
        notifyEdited:()=>{throw Error("Archive command edited visibility");},
        updateSaveButtonState:()=>{throw Error("Archive command edited draft");}
    });
    vm.runInContext(read("policy-dropdown.js"),ctx);
    vm.runInContext(code,ctx);
    const initial=clone(ctx.draftValues);
    ctx.paintArchiveState();
    const open=async()=>{ctx.setSharingOpen(true);await tick();};
    const commands=()=>ctx.sharingList.children.filter(e=>e.dataset.visibilityAction);
    const command=()=>{assert.equal(commands().length,1);return commands()[0];};
    const choose=async()=>{ctx.chooseSharing(command());await tick();};
    const unchanged=()=>assert.deepEqual(clone(ctx.draftValues),initial);
    return {ctx,calls,requests,published,statuses,open,commands,command,choose,unchanged};
}
function assertCommand(h,action,disabled=false) {
    const c=h.command();
    assert.equal(c.dataset.visibilityAction,action);
    assert.equal(c.children[1].textContent,action==="archive"?"Archive":"Restore");
    assert.equal(c.getAttribute("aria-disabled"),disabled?"true":null);
}
for(const archived of [false,true]) {
    test(archived?"Archived member renders only Restore":"Active member renders only Archive",async()=>{
        const h=harness(archived);
        await h.open();
        assertCommand(h,archived?"restore":"archive");
        const url=new URL(h.requests[0],"https://test.local");
        assert.equal(url.pathname,"/api/me/custom-fields");
        assert.equal(url.searchParams.get("customFieldTypeCode"),"3");
        assert.equal(url.searchParams.get("objectType"),"member");
        assert.equal(url.searchParams.get("objectId"),"member-guid");
    });
}
test("Archive dispatches true, confirms state, leaves visibility intact and exposes Restore",async()=>{
    const h=harness();await h.open();await h.choose();
    assert.deepEqual(h.calls,[true]);assert.equal(h.ctx.isArchived,true);
    assert.equal(h.ctx.member.isArchived,true);assert.equal(h.ctx.archiveIndicator.hidden,false);
    assert.equal(h.ctx.cardDetails.classList.contains("is-archived"),true);
    assert.deepEqual(h.published,[["member-guid",{isArchived:true}]]);h.unchanged();
    await h.open();assertCommand(h,"restore");
});
test("Restore dispatches false, confirms state, leaves visibility intact and exposes Archive",async()=>{
    const h=harness(true);await h.open();await h.choose();
    assert.deepEqual(h.calls,[false]);assert.equal(h.ctx.isArchived,false);
    assert.equal(h.ctx.member.isArchived,false);assert.equal(h.ctx.archiveIndicator.hidden,true);
    assert.equal(h.ctx.cardDetails.classList.contains("is-archived"),false);
    assert.deepEqual(h.published,[["member-guid",{isArchived:false}]]);h.unchanged();
    await h.open();assertCommand(h,"archive");
});
test("Read-only members cannot Archive or Restore",async()=>{
    for(const archived of [false,true]){
        const h=harness(archived,{editable:false});await h.open();
        assertCommand(h,archived?"restore":"archive",true);
        await h.choose();assert.deepEqual(h.calls,[]);h.unchanged();
    }
});
test("Unsaved member changes block archiving",async()=>{
    const h=harness(false,{dirty:true});await h.open();await h.choose();
    assert.deepEqual(h.calls,[]);assert.equal(h.ctx.isArchived,false);
    assert.match(h.statuses[0][0],/Save or cancel/);h.unchanged();
});
test("Failed and unconfirmed Archive or Restore preserve original state",async()=>{
    for(const archived of [false,true]){
        for(const persist of [()=>{throw Error("Request failed");},next=>!next]){
            const h=harness(archived,{persist});await h.open();await h.choose();
            assert.deepEqual(h.calls,[!archived]);assert.equal(h.ctx.isArchived,archived);
            assert.equal(h.ctx.member.isArchived,archived);assert.equal(h.ctx.archiveBusy,false);
            assert.deepEqual(h.published,[]);assert.equal(h.statuses[0][1],"error");h.unchanged();
            await h.open();assertCommand(h,archived?"restore":"archive");
        }
    }
});
test("Duplicate command is suppressed while persistence is pending",async()=>{
    let finish;
    const h=harness(false,{persist:()=>new Promise(resolve=>{finish=resolve;})});
    await h.open();const command=h.command();h.ctx.chooseSharing(command);
    assert.equal(h.ctx.archiveBusy,true);
    h.ctx.chooseSharing(command);assert.deepEqual(h.calls,[true]);
    finish(true);await tick();assert.equal(h.ctx.archiveBusy,false);assert.equal(h.ctx.isArchived,true);
});
test("Missing definitions or failed definition read cannot produce an archive command",async()=>{
    for(const config of [{fields:fields.filter(x=>x.fieldName!=="Archive"&&x.fieldName!=="Restore")},{fetchError:true}]){
        const h=harness(false,config);await h.open();assert.equal(h.commands().length,0);
        assert.deepEqual(h.calls,[]);
    }
});
