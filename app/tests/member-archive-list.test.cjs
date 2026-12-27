const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
const legacy = read('js/legacy-app.js');
const navigator = read('js/navigator.js');
const css = read('css/members.css');
const settings = legacy.slice(legacy.indexOf('const showArchivedMembersKey'),legacy.indexOf('function createMembersSystemPanel'));
function setup(stored) {
    const values = new Map(stored === undefined ? [] : [['pb.members.showArchivedMembers',stored]]);
    function element(tag) {
        return {tag, children:[], listeners:{}, classes:new Set(), setAttribute(){},
            appendChild(child){this.children.push(child);return child;},
            classList:{toggle(name,on){this.owner.classes[on?'add':'delete'](name);}},
            addEventListener(name,fn){this.listeners[name]=fn;}, focus(){},
            closest(){return toolbar;}, showModal(){this.open=true;}, close(){this.open=false;}};
    }
    const toolbar=element('toolbar'), list=element('list');
    list.classList.owner=list;
    const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
    const ctx=vm.createContext({window:{localStorage:storage},document:{createElement:element,createElementNS:(_,tag)=>element(tag)}});
    vm.runInContext(settings,ctx);
    ctx.applyArchivedMemberVisibility(list);
    let changes=0;
    const button=ctx.createMembersSettingsButton(list,()=>changes++);
    button.listeners.click();
    const dialog=toolbar.children[0], checkbox=dialog.children[1].children[1];
    return {ctx, list, button, dialog, checkbox, values, changes:()=>changes};
}
test('Default hides archived cards, checkbox shows them and persists the display setting',()=>{
    const ui=setup();
    assert.equal(ui.checkbox.checked,false);
    assert.equal(ui.list.classes.has('hide-archived-members'),true);
    ui.checkbox.checked=true; ui.checkbox.listeners.change();
    assert.equal(ui.list.classes.has('hide-archived-members'),false);
    assert.equal(ui.values.get('pb.members.showArchivedMembers'),'true');
    assert.equal(ui.changes(),1);
    ui.dialog.close(); ui.button.listeners.click();
    assert.equal(ui.checkbox.checked,true);
    ui.checkbox.checked=false; ui.checkbox.listeners.change();
    assert.equal(ui.list.classes.has('hide-archived-members'),true);
    assert.equal(ui.values.get('pb.members.showArchivedMembers'),'false');
});
test('Saved checked preference is applied before cards arrive',()=>{
    const ui=setup('true');
    assert.equal(ui.checkbox.checked,true);
    assert.equal(ui.list.classes.has('hide-archived-members'),false);
    assert.match(legacy,/memberScrollList.className = "member-scroll-list";\s*applyArchivedMemberVisibility\(memberScrollList\)/);
    assert.match(css,/\.member-scroll-list\.hide-archived-members \.member-card\.is-archived:not\(\.is-selected-member-card\)\s*\{\s*display: none;\s*\}/);
});
test('Navigator checks pagination after a filter change and after a confirmed archive write',async()=>{
    const handler=navigator.slice(navigator.indexOf('    function memberListVisibilityChanged()'),navigator.indexOf('    function bindMemberPaneScroll()'));
    let fills=0, near=true, frame, reject=false;
    const ctx=vm.createContext({workspaceTreeEnabled:()=>true,memberPaneNeedsAnotherBatch:()=>near,
        requestNextWorkspaceMemberDetails:()=>fills++,getAccountId:()=> 'a',renderedAccountId:'a',
        selectedPathKey:'p',row:{pathKey:'p'},id:'m',deleteBranch:[],window:{requestAnimationFrame:fn=>frame=fn},
        setMemberArchiveAtAnchor:async(_a,_id,_row,_branch,flag)=>{if(reject)throw Error('blocked');return flag;}});
    vm.runInContext(handler,ctx);
    ctx.memberListVisibilityChanged(); assert.equal(fills,1);
    near=false; ctx.memberListVisibilityChanged(); assert.equal(fills,1); near=true;
    const start=navigator.indexOf('            setMemberArchive: async function (isArchived)');
    const end=navigator.indexOf('            loadNotes:',start);
    const write=vm.runInContext('({'+navigator.slice(start,end)+'}).setMemberArchive',ctx);
    assert.equal(await write(true),true); assert.equal(fills,1);
    frame(); assert.equal(fills,2);
    ctx.selectedPathKey='other'; frame(); assert.equal(fills,2);
    reject=true; frame=null; await assert.rejects(write(false),/blocked/); assert.equal(frame,null);
});
