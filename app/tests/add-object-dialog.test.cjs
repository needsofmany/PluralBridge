const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Small DOM adapter: run the actual anchor dialog and policy rendering without a database.
class Node {
    constructor(tag) {
        this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {};
        this.className = ''; this.dataset = {}; this.hidden = false; this.disabled = false;
        this.value = ''; this.textContent = ''; this.scrollHeight = 0; this.clientHeight = 0;
        this.style = {setProperty(){}};
        this.classList = {
            contains: c => this.className.split(/\s+/).includes(c),
            add: c => this.classList.toggle(c, true),
            toggle: (c, on) => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                if (on) set.add(c); else set.delete(c);
                this.className = [...set].join(' ');
            }
        };
    }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    appendChild(node) { this.children.push(node); return node; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    setAttribute(k,v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(k,fn) { this.listeners[k] = fn; }
    findAll(predicate) { return this.children.flatMap(n => [...(predicate(n) ? [n] : []), ...n.findAll(predicate)]); }
    focus() { this.focused = true; }
    showModal() { this.open = true; }
    fire(k,event = {}) { return this.listeners[k]?.({preventDefault(){},stopPropagation(){},...event}); }
}
const row = (objectType, objectId, anchorName) => ({objectType, objectId, pathKey: objectId, anchorName});
const system = row('system','s','System A'), group = row('group','g','Group A'), place = row('place','p','Place A'), member = row('member','m','Member A');
const accountRow = row('account','acct','This account');
function setup(mode='system', initial=system, editContext=null, realTree=false) {
    let account='acct', controller, dialog, treeOptions, closed=0, resolve;
    const requests=[], menus=[];
    const body = new Node('body'), window = new Node('window');
    window.requestAnimationFrame = fn => fn();
    const document = new Node('document');
    document.body = body; document.createElement = t => new Node(t); document.createElementNS = (_,t) => new Node(t);
    const context = vm.createContext({window,document,AbortController});
    for (const file of ['policy-dropdown.js','dialog-tree.js','add-object-dialog.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js',file),'utf8'),context);
    const policy = window.PluralBridge.policyDropdown;
    const host = {
        readMapSnapshot:()=>({accountId:'acct',rows:[system,group,place,member]}), currentAccountId:()=>account,
        setOpener(){},setController:c=>controller=c,setDialog:d=>dialog=d,
        createTreeExpansion:rows=>realTree?window.PluralBridge.dialogTree.createTreeExpansion(rows):({membersOpen:{s:false},expanded:false}), accountDestinationRow:()=>accountRow,
        containingAnchor:()=>initial, isModeDestination:r=>Boolean(r && ['system','group','place','account'].includes(r.objectType)),
        destinationDisplayName:r=>r.anchorName, policyChoices:policy.policyChoices, paintInheritanceHint:policy.paintInheritanceHint,
        createPolicyDropdown(options) { const menu=policy.createPolicyDropdown(options); menus.push({options,menu}); return menu; },
        renderDialogTree(tree,rows,exp,options){
            treeOptions=options;
            if(realTree) window.PluralBridge.dialogTree.renderDialogTree(tree,rows,exp,options);
            else assert.equal(exp.membersOpen.s,true);
        },
        treeFullyOpen:exp=>exp.expanded, setTreeFullyOpen:(exp,v)=>exp.expanded=v,
        dialogChevron:()=>new Node('svg'), dialogPencil:()=>new Node('svg'), createStatusMessage:()=>new Node('p'),
        closeDialog(){closed++; controller.abort(); dialog.open=false;},
        createAnchor(kind,request){requests.push({kind,request:JSON.parse(JSON.stringify(request))}); return new Promise(r=>resolve=r);},
        saveAnchorEdit(kind,request){requests.push({kind,editing:true,request:JSON.parse(JSON.stringify(request))}); return new Promise(r=>resolve=r);}
    };
    window.PluralBridge.addObjectDialog.present(host,null,mode,editContext);
    const byClass = c=>dialog.findAll(n=>n.classList.contains(c));
    const byId = id=>dialog.findAll(n=>n.id===id)[0];
    const byText = s=>dialog.findAll(n=>n.tag==='button' && n.textContent===s)[0];
    return {dialog,menus,requests,byClass,byId,byText,window,select:r=>treeOptions.onSelect(r),tree:()=>treeOptions,
        closed:()=>closed,changeAccount:()=>{account='different';},complete:(outcome={status:'Preview only'})=>resolve(outcome),
        submit:()=>dialog.findAll(n=>n.tag==='form')[0].fire('submit')};
}

for (const mode of ['system','group','place']) test(`${mode}: shared compact layout and section policies`, () => {
    const t=setup(mode), title='Add '+mode[0].toUpperCase()+mode.slice(1);
    assert.equal(t.byId('member-add-overlay-title').textContent,title);
    assert.equal(t.byClass('member-add-dialog-tree')[0].getAttribute('aria-label'),title+' to:');
    assert.deepEqual(t.menus.map(x=>x.options.layout),['section','section']);
    assert.deepEqual(t.byClass('member-header-menu-note').map(n=>n.textContent),['Who can see you.','What are you allowed to do.','Used to identify this anchor throughout the app.']);
    assert.deepEqual(t.byClass('member-add-dialog-actions')[0].children.map(n=>n.textContent),['Save','Cancel']);
    assert.equal(t.byId('member-add-overlay-name').hidden,true);
    assert.equal(t.byId('member-add-overlay-description').hidden,true);
    assert.equal(t.dialog.findAll(n=>n.tag==='input' && n.type==='color').length,1);
    assert.equal(t.byId('member-add-overlay-anchor-color').value,'#397fb0');
    assert.equal(t.tree().leadingRows[0],accountRow);
    assert.equal(t.tree().canSelect(member),false);
});

test('inheritance follows destination, explicit choices survive subsequent selection',()=>{
    const t=setup('group');
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['inherit','inherit']);
    assert.equal(t.byClass('member-policy-hint')[0].textContent,'Inherited from System A');
    t.select(accountRow);
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['1','owner']);
    t.select(group);
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['inherit','inherit']);
    t.menus[0].options.setValue('2');
    t.select(place);
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['2','inherit']);
    assert.equal(t.byClass('member-policy-hint')[0].getAttribute('aria-hidden'),'true');
    assert.equal(t.byClass('member-policy-hint')[1].textContent,'Inherited from Place A');
    t.select(member);
    assert.equal(t.tree().selectedPathKey,'p');
});

test('blank Save validates; inline edits, latest destination and policies reach existing save path',async()=>{
    const t=setup('place'), name=t.byId('member-add-overlay-name'), description=t.byId('member-add-overlay-description');
    await t.submit(); assert.equal(t.requests.length,0); assert.equal(name.hidden,false);
    name.value='  Orange Fox  '; name.fire('keydown',{key:'Enter'});
    assert.equal(name.hidden,true); assert.equal(t.byClass('member-object-value')[0].textContent,'Orange Fox');
    t.select(group); assert.equal(name.value,'  Orange Fox  ');
    t.byClass('member-add-dialog-pencil')[0].fire('click'); description.value=' Description ';
    t.menus[1].options.setValue('editor');
    t.byId('member-add-overlay-anchor-color').value='#c74498';
    const pending=t.submit(); assert.equal(t.byText('Save').disabled,true);
    await t.submit(); assert.equal(t.requests.length,1);
    assert.deepEqual(t.requests[0],{kind:'place',request:{accountId:'acct',rows:[system,group,place,member],displayName:'Orange Fox',description:'Description',visibility:'inherit',permission:'editor',destination:{objectType:'group',objectId:'g',pathKey:'g',anchorName:'Group A'},color:'#c74498'}});
    t.complete(); await pending;
    assert.equal(t.byClass('member-add-dialog-status')[0].textContent,'Preview only');
    assert.equal(t.byText('Save').disabled,false);
});

test('confirmed Save closes; cancel and selection are locked while saving',async()=>{
    const t=setup('system');
    t.byId('member-add-overlay-name').value='New System';
    const pending=t.submit();
    t.byText('Cancel').fire('click');
    t.dialog.fire('cancel');
    t.select(group);
    assert.equal(t.closed(),0);
    assert.equal(t.tree().selectedPathKey,'s');
    assert.equal(t.byText('Cancel').disabled,true);
    t.complete({created:true,anchorId:'created'});
    await pending;
    assert.equal(t.closed(),1);
});

test('known rejection preserves draft; uncertain save blocks retries',async()=>{
    const t=setup('group');
    const name=t.byId('member-add-overlay-name');
    name.value='Keep me';
    let pending=t.submit();
    t.complete({error:true,status:'Access denied'});
    await pending;
    assert.equal(t.closed(),0);
    assert.equal(name.value,'Keep me');
    assert.equal(t.byText('Save').disabled,false);
    pending=t.submit();
    t.complete({error:true,uncertain:true,status:'Reload the map'});
    await pending;
    assert.equal(t.byText('Save').disabled,true);
    assert.equal(t.byText('Cancel').disabled,false);
    await t.submit();
    assert.equal(t.requests.length,2);
});

test('description preview More/Less and Escape preserve previous draft',()=>{
    const t=setup(), input=t.byId('member-add-overlay-description'), preview=t.byId('member-object-description-preview'), more=t.byClass('member-object-more')[0];
    assert.equal(more.hidden,true);
    t.byClass('member-add-dialog-pencil')[0].fire('click'); input.value='One\nTwo\nThree\nFour';
    preview.scrollHeight=72; preview.clientHeight=54; input.fire('blur');
    assert.equal(more.hidden,false); more.fire('click'); assert.equal(more.textContent,'Less'); assert.equal(preview.classList.contains('is-expanded'),true);
    more.fire('click'); assert.equal(more.textContent,'More');
    t.byClass('member-add-dialog-pencil')[0].fire('click'); input.value='another'; input.fire('keydown',{key:'Escape'});
    assert.equal(input.value,'One\nTwo\nThree\nFour'); assert.equal(t.closed(),0);
});

test('standalone initial destination, expand button, cancel and account change',()=>{
    const t=setup('system',null);
    assert.equal(t.tree().selectedPathKey,'acct'); assert.deepEqual(t.menus.map(m=>m.options.getValue()),['1','owner']);
    const expand=t.byClass('member-add-dialog-expand-all')[0];
    expand.fire('click'); assert.equal(expand.getAttribute('aria-label'),'Collapse all');
    t.byText('Cancel').fire('click'); assert.equal(t.closed(),1); assert.equal(t.requests.length,0);
    const u=setup(); u.changeAccount(); u.window.fire('focus'); assert.equal(u.closed(),1);
});

for (const mode of ['system','group','place']) test('Edit '+mode+' reuses form with loaded values and fixed placement',async()=>{
    const profile={displayName:'Persisted name',description:'Persisted description',visibilityMode:'explicit',
        visibilityTypeId:2,permissionMode:'inherit',permissionCode:null,hasStoredPolicy:true,color:'#12345678'};
    const anchor={...row(mode,'edit','Existing anchor'),parentPathKey:group.pathKey};
    const t=setup(mode,system,{snapshot:{accountId:'acct',selectedPathKey:anchor.pathKey,rows:[system,group,place,member,anchor]},profile,parent:group});
    assert.equal(t.byId('member-add-overlay-title').textContent,'Edit '+mode[0].toUpperCase()+mode.slice(1));
    assert.equal(t.byId('member-add-overlay-name').value,'Persisted name');
    assert.equal(t.byId('member-add-overlay-description').value,'Persisted description');
    assert.equal(t.dialog.getAttribute('data-anchor-edit'),'');
    const color=t.byId('member-add-overlay-anchor-color');
    assert.equal(color.type,'color');
    assert.equal(color.value,'#123456');
    let picked=0;
    color.showPicker=()=>picked++;
    t.byText('Change color').fire('click');
    assert.equal(picked,1);
    const colorLabel=t.byClass('member-object-label').find(n=>n.textContent==='Anchor Color:');
    color.value='#c74498'; color.fire('input'); color.fire('change');
    assert.equal(t.byText('Save').disabled,false);
    assert.equal(colorLabel.classList.contains('is-anchor-field-dirty'),true);
    assert.equal(t.byClass('member-card-unsaved-indicator')[0].classList.contains('is-visible'),true);
    assert.equal(t.requests.length,0);
    color.value='#123456'; color.fire('change');
    assert.equal(colorLabel.classList.contains('is-anchor-field-dirty'),false);
    assert.equal(t.byClass('member-card-unsaved-indicator')[0].classList.contains('is-visible'),false);
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['2','inherit']);
    assert.equal(t.tree().selectedPathKey,'edit');
    assert.equal(t.tree().leadingRows.length,0);
    assert.equal(t.tree().canSelect(anchor),true);
    assert.equal(t.tree().canSelect(group),false);
    assert.equal(t.byClass('member-policy-hint')[1].textContent,'Inherited from Group A');
    assert.equal(t.byClass('member-add-dialog-tree')[0].getAttribute('aria-label'),'Current anchor:');
    assert.equal(t.tree().canSelect(system),false);
    t.select(system);
    assert.equal(t.tree().selectedPathKey,'edit');
    assert.equal(t.byText('Save').disabled,true);
    const indicator=t.byClass('member-card-unsaved-indicator')[0];
    assert.equal(indicator.textContent,'Unsaved changes');
    assert.equal(indicator.classList.contains('is-visible'),false);
    await t.submit();
    assert.equal(t.requests.length,0);
    const name=t.byId('member-add-overlay-name');
    name.value='Updated name';
    name.fire('input');
    assert.equal(t.byText('Save').disabled,false);
    assert.equal(indicator.classList.contains('is-visible'),true);
    const pending=t.submit();
    assert.equal(t.requests.length,1);
    assert.equal(t.requests[0].editing,true);
    assert.equal(t.requests[0].kind,mode);
    assert.equal(t.requests[0].request.anchor.pathKey,'edit');
    assert.equal(t.requests[0].request.displayName,'Updated name');
    assert.equal(t.requests[0].request.visibility,'2');
    assert.equal(t.requests[0].request.permission,'inherit');
    assert.equal(t.requests[0].request.setColor,false);
    assert.equal(t.requests[0].request.color,null);
    t.complete({saved:true});
    await pending;
    assert.equal(t.closed(),1);
});

test('Edit root with missing policy does not receive Add defaults',()=>{
    const t=setup('group',null,{snapshot:{accountId:'acct',selectedPathKey:group.pathKey,rows:[system,group,place,member]},
        profile:{displayName:'Existing root',description:null,hasStoredPolicy:false,visibilityMode:null,permissionMode:null},parent:accountRow});
    assert.deepEqual(t.menus.map(m=>m.options.getValue()),['','']);
    assert.equal(t.tree().selectedPathKey,'g');
    assert.equal(t.tree().leadingRows.length,0);
    assert.equal(t.byText('Save').disabled,true);
});

test('actual Edit tree disables every node except the exact edited occurrence',()=>{
    const edited={...group,parentPathKey:system.pathKey};
    const alternate={...group,pathKey:'other-occurrence',parentPathKey:place.pathKey};
    const nestedMember={...member,parentPathKey:edited.pathKey};
    const rows=[system,edited,nestedMember,place,alternate];
    const t=setup('group',system,{snapshot:{accountId:'acct',selectedPathKey:edited.pathKey,rows},
        profile:{displayName:'Existing group',visibilityMode:'inherit',permissionMode:'inherit'},parent:system},true);
    const buttons=t.byClass('member-system-node-button');
    assert.equal(buttons.length,5);
    assert.deepEqual(buttons.filter(b=>!b.disabled).map(b=>b.getAttribute('data-path-key')),['g']);
    assert.equal(buttons.filter(b=>b.disabled).length,4);
    assert.ok(buttons.filter(b=>b.disabled).every(b=>b.getAttribute('aria-disabled')==='true' && b.classList.contains('is-not-destination')));
    assert.ok(t.byClass('member-system-tree-toggle').every(b=>!b.disabled));
});

test('Add tree keeps its existing selection behavior',()=>{
    const t=setup('group',system,null,true);
    const buttons=t.byClass('member-system-node-button');
    assert.ok(buttons.every(b=>!b.disabled));
    assert.equal(t.tree().canSelect(member),false);
    assert.equal(t.tree().canSelect(accountRow),true);
});

test('Edit dirty state tracks all five fields and clears each independently',async()=>{
    const profile={displayName:'Original',description:'Original description',visibilityMode:'explicit',
        visibilityTypeId:2,permissionMode:'inherit',permissionCode:null,hasStoredPolicy:true};
    const t=setup('group',null,{snapshot:{accountId:'acct',selectedPathKey:group.pathKey,rows:[system,group,place,member]},profile,parent:accountRow});
    const name=t.byId('member-add-overlay-name'),description=t.byId('member-add-overlay-description');
    const indicator=t.byClass('member-card-unsaved-indicator')[0];
    assert.deepEqual(t.byClass('member-add-dialog-actions')[0].children.map(n=>n.textContent),
        ['Unsaved changes','Cancel','Save']);
    const labels=t.byClass('member-object-label');
    const color=t.byId('member-add-overlay-anchor-color');
    const surfaces=[labels[0],labels[1],t.menus[0].menu.root,t.menus[1].menu.root,labels[2]];
    const fieldNames=['name','description','visibility','permission','color'];
    function check(dirty,disabled=!dirty,expected=[]) {
        assert.equal(indicator.classList.contains('is-visible'),dirty);
        assert.equal(t.byText('Save').disabled,disabled);
        assert.deepEqual(fieldNames.filter((_,i)=>surfaces[i].classList.contains('is-anchor-field-dirty')),expected);
    }
    check(false);
    name.value='Changed'; name.fire('input'); check(true,false,['name']);
    name.value=''; name.fire('input'); check(true,true,['name']);
    name.value='Original'; name.fire('input'); check(false);
    description.value='Changed'; description.fire('input'); check(true,false,['description']);
    name.value='Changed'; name.fire('input'); check(true,false,['name','description']);
    name.value='Original'; name.fire('input'); check(true,false,['description']);
    description.value='Original description'; description.fire('input'); check(false);
    t.menus[0].options.setValue('inherit'); check(true,false,['visibility']);
    t.menus[0].menu.refresh(); check(true,false,['visibility']);
    t.menus[0].options.setValue('2'); check(false);
    t.menus[1].options.setValue('owner'); check(true,false,['permission']);
    t.menus[1].options.setValue('inherit'); check(false);
    color.value='#c74498'; color.fire('input'); check(true,false,['color']);
    name.value='Changed'; name.fire('input'); check(true,false,['name','color']);
    name.value='Original'; name.fire('input'); check(true,false,['color']);
    color.value='#397fb0'; color.fire('change'); check(false);
    t.byText('Change name').fire('click');
    name.value='Draft'; name.fire('input'); check(true,false,['name']);
    name.fire('keydown',{key:'Escape'}); check(false);
    name.value='Changed'; name.fire('input');
    const pending=t.submit();
    assert.equal(t.byText('Save').disabled,true);
    t.complete({error:true,status:'Rejected'});
    await pending;
    check(true,false,['name']);
});


test('Edit color alone submits explicit color change',async()=>{
    const t=setup('group',null,{snapshot:{accountId:'acct',selectedPathKey:group.pathKey,rows:[group]},
        profile:{displayName:'Existing',color:'#12345678',visibilityMode:'inherit',permissionMode:'inherit'},
        parent:accountRow});
    const color=t.byId('member-add-overlay-anchor-color');
    assert.equal(color.value,'#123456');
    color.value='#c74498'; color.fire('change');
    assert.equal(t.byText('Save').disabled,false);
    const pending=t.submit();
    assert.equal(t.requests.length,1);
    assert.equal(t.requests[0].request.setColor,true);
    assert.equal(t.requests[0].request.color,'#c74498');
    t.complete({saved:true}); await pending;
    assert.equal(t.closed(),1);
});
