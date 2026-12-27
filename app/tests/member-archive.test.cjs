const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../src/js', name), 'utf8');

function clientWith(fetch) {
    const window = {};
    vm.runInNewContext(source('api-client.js'), {window, fetch});
    return window.PluralBridge.apiClient;
}
const request = {accountId:'a', anchorObjectType:'group', anchorObjectId:'g', branch:'group:g', isArchived:true};
test('Archive and restore send the captured account and anchor, requiring the matching stored flag', async () => {
    let sent;
    const client = clientWith(async (url, options) => {
        sent = {url, options};
        return {status:200, text:async()=>JSON.stringify({memberId:'m', isArchived:JSON.parse(options.body).isArchived})};
    });
    for (const isArchived of [true, false]) {
        const body = {...request, isArchived};
        assert.equal(await client.setMemberArchive('m', body), isArchived);
        assert.equal(sent.url, '/api/me/anchor-members/m/archive');
        assert.equal(sent.options.method, 'PUT');
        assert.deepEqual(JSON.parse(sent.options.body), body);
    }
});
test('Unconfirmed and rejected writes cannot report success', async () => {
    for (const payload of [{memberId:'other', isArchived:true}, {memberId:'m', isArchived:false}, {}]) {
        const client = clientWith(async()=>({status:200, text:async()=>JSON.stringify(payload)}));
        await assert.rejects(client.setMemberArchive('m', request), /could not be confirmed/);
    }
    const forbidden = clientWith(async()=>({status:403,text:async()=>'{"error":"Forbidden"}'}));
    await assert.rejects(forbidden.setMemberArchive('m', request), /Forbidden/);
});
function card(archived, write) {
    const sourceCode = source('member-card.js');
    const choices = sourceCode.slice(sourceCode.indexOf('    function legacyVisibilityChoices()'), sourceCode.indexOf('    function currentSharingChoice('));
    const state = sourceCode.slice(sourceCode.indexOf('    function updateCardEditability()'), sourceCode.indexOf('    function paintPreviewControls()'));
    const editAllowed = sourceCode.slice(sourceCode.indexOf('    function memberEditingAllowed()'), sourceCode.indexOf('    const draftValues ='));
    const control = () => ({disabled:false, setAttribute(){}});
    const ctx = {
        isArchived:archived, archiveBusy:false, allowProfileEditing:true,
        options:{setMemberArchive:write,deleteMember(){}}, member:{isArchived:archived}, isSaving:false, frontingRequest:null, activeEdit:null,
        draftValues:{visibilityKnown:true, visibilityTypeId:3}, archiveIndicator:{hidden:true},
        cardDetails:{open:false,classList:{toggle(name,on){ctx.archivedClass=on;},remove(){}}},
        fieldRows:{name:{editButton:control()},pronouns:{editButton:control()},description:{editButton:control()}},
        colorPencil:control(),colorInput:control(),colorSwatch:control(),avatarPencil:control(),
        avatarUpload:control(),avatarFile:control(),avatarMenu:{hidden:true},frontingButton:control(),
        sharingButton:control(),permissionLabel:{},permissionControl:control(),closePermissionMenu(){},
        settingsPane:{querySelector(){return ctx.deleteButton;}},deleteButton:control(),
        customInfoView:null,
        notesView:{setEditable(v){ctx.notesEditable=v;},isSaving(){return false;},isComposing(){return false;}},
        updateSaveButtonState(){}, syncAvatarMenu(){}, cardIsDirty(){return ctx.dirty===true;},
        paintSharing(){ctx.refreshVisibilityFixture();}, changeTracking(){return null;},
        setProfileStatus(message,type){ctx.error=message;}
    };
    vm.createContext(ctx);
    vm.runInContext(editAllowed+choices+state,ctx);
    vm.runInContext(`function refreshVisibilityFixture() {
        liveVisibilityChoices = [
            { id: "", label: "Not set" }, { id: "inherit", label: "Inherit" },
            { id: "1", label: "Only you" }, { id: "2", label: "Trusted friends" },
            { id: "3", label: "All friends" }, { id: "4", label: "Selected people", disabled: true },
            { id: "__action", action: isArchived === true ? "restore" : "archive", label: isArchived === true ? "Restore" : "Archive" }
        ];
    }`,ctx);
    ctx.refreshVisibilityFixture();
    ctx.actions=()=>Array.from(ctx.visibilityChoices().filter(x=>x.action),x=>x.label);
    return ctx;
}
test('Exactly one archive command is always visible; unknown and read-only states cannot write',()=>{
    for (const [flag, expected] of [[false,['Archive']], [true,['Restore']], [null,['Archive']]]) {
        const c=card(flag, async v=>v);
        assert.deepEqual(c.actions(),expected);
        assert.equal(c.visibilityChoices().find(x=>x.action).disabled,flag===null);
        assert.ok(c.visibilityChoices().some(x=>x.label==='All friends'));
        c.options={};
        assert.deepEqual(c.actions(),expected);
        assert.equal(c.visibilityChoices().find(x=>x.action).disabled,true);
        c.options={setMemberArchive:async v=>v}; c.allowProfileEditing=false;
        assert.deepEqual(c.actions(),expected);
        assert.equal(c.visibilityChoices().find(x=>x.action).disabled,true);
    }
});
test('The workspace profile reaches the menu with its server archive bit intact',()=>{
    const src=source('navigator.js');
    const start=src.indexOf('    function profileForCard(');
    const end=src.indexOf('    function selectedBranch(',start);
    const ctx={window:{PluralBridge:{members:{readMemberProfilePreview:()=>({isArchived:false})}}},
        storedMemberColor:x=>x, canonicalVisibilityId:x=>x};
    vm.createContext(ctx);
    vm.runInContext(src.slice(start,end),ctx);
    for (const flag of [false,true]) {
        const profile=ctx.profileForCard({memberId:'m',isArchived:flag},'m','a',false);
        assert.equal(profile.isArchived,flag);
        const c=card(profile.isArchived,async v=>v);
        assert.deepEqual(c.actions(),[flag?'Restore':'Archive']);
        assert.equal(c.visibilityChoices().find(x=>x.action).disabled,false);
    }
});
test('Archive changes indicator and menu only after success; restore reverses both',async()=>{
    let finish;
    const c=card(false, v=>new Promise(resolve=>{finish=()=>resolve(v);}));
    const pending=c.changeMemberArchive(true);
    assert.deepEqual(c.actions(),['Archive']);
    assert.equal(c.member.isArchived,false);
    assert.equal(c.visibilityChoices().find(x=>x.action).disabled,true);
    finish(); await pending;
    assert.deepEqual(c.actions(),['Restore']);
    assert.equal(c.archivedClass,true); assert.equal(c.archiveIndicator.hidden,false);
    c.options.setMemberArchive=async v=>v;
    await c.changeMemberArchive(false);
    assert.deepEqual(c.actions(),['Archive']);
    assert.equal(c.archivedClass,false); assert.equal(c.archiveIndicator.hidden,true);
    assert.equal(c.draftValues.visibilityTypeId,3);
});
test('A failed write preserves the flag, visibility and menu',async()=>{
    const c=card(false,async()=>{throw new Error('blocked');});
    await c.changeMemberArchive(true);
    assert.equal(c.member.isArchived,false);
    assert.deepEqual(c.actions(),['Archive']);
    assert.equal(c.draftValues.visibilityTypeId,3);
    assert.equal(c.error,'blocked'); assert.equal(c.archiveBusy,false);
});

test('Archived cards lock all mutation controls and Restore unlocks them',async()=>{
    const c=card(true,async v=>v);
    const controls=[...Object.values(c.fieldRows).map(row=>row.editButton),c.colorPencil,c.colorInput,c.avatarPencil,c.avatarUpload,c.avatarFile,c.frontingButton,c.permissionControl,c.deleteButton];
    c.paintArchiveState();
    assert.ok(controls.every(item=>item.disabled));
    assert.equal(c.permissionLabel.inert,true);
    assert.equal(c.notesEditable,false);
    assert.equal(c.sharingButton.disabled,false);
    assert.deepEqual(c.actions(),['Restore']);
    assert.ok(c.visibilityChoices().filter(x=>!x.action).every(x=>x.disabled));
    await c.changeMemberArchive(false);
    assert.ok(controls.every(item=>!item.disabled));
    assert.equal(c.notesEditable,true);
    assert.equal(c.permissionLabel.inert,false);
    assert.deepEqual(c.actions(),['Archive']);
    assert.equal(c.visibilityChoices().find(x=>x.label==='All friends').disabled,false);
});
test('An archive request preserves unsaved work by requiring Save or Cancel first',async()=>{
    let calls=0;
    const c=card(false,async v=>{calls++;return v;});
    c.dirty=true;
    await c.changeMemberArchive(true);
    assert.equal(calls,0);
    assert.equal(c.member.isArchived,false);
    assert.match(c.error,/Save or cancel/);
});
