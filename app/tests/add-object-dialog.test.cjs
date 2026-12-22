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
function setup(mode='system', initial=system) {
    let account='acct', controller, dialog, treeOptions, closed=0, resolve;
    const requests=[], menus=[];
    const body = new Node('body'), window = new Node('window');
    window.requestAnimationFrame = fn => fn();
    const document = new Node('document');
    document.body = body; document.createElement = t => new Node(t); document.createElementNS = (_,t) => new Node(t);
    const context = vm.createContext({window,document,AbortController});
    for (const file of ['policy-dropdown.js','add-object-dialog.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js',file),'utf8'),context);
    const policy = window.PluralBridge.policyDropdown;
    const host = {
        readMapSnapshot:()=>({accountId:'acct',rows:[system,group,place,member]}), currentAccountId:()=>account,
        setOpener(){},setController:c=>controller=c,setDialog:d=>dialog=d,
        createTreeExpansion:()=>({membersOpen:{s:false},expanded:false}), accountDestinationRow:()=>accountRow,
        containingAnchor:()=>initial, isModeDestination:r=>Boolean(r && ['system','group','place','account'].includes(r.objectType)),
        destinationDisplayName:r=>r.anchorName, policyChoices:policy.policyChoices, paintInheritanceHint:policy.paintInheritanceHint,
        createPolicyDropdown(options) { const menu=policy.createPolicyDropdown(options); menus.push({options,menu}); return menu; },
        renderDialogTree(tree,rows,exp,options){treeOptions=options; assert.equal(exp.membersOpen.s,true);},
        treeFullyOpen:exp=>exp.expanded, setTreeFullyOpen:(exp,v)=>exp.expanded=v,
        dialogChevron:()=>new Node('svg'), dialogPencil:()=>new Node('svg'), createStatusMessage:()=>new Node('p'),
        closeDialog(){closed++; controller.abort(); dialog.open=false;},
        holdAccountPreview(kind,request){requests.push({kind,request:JSON.parse(JSON.stringify(request))}); return new Promise(r=>resolve=r);}
    };
    window.PluralBridge.addObjectDialog.present(host,null,mode);
    const byClass = c=>dialog.findAll(n=>n.classList.contains(c));
    const byId = id=>dialog.findAll(n=>n.id===id)[0];
    const byText = s=>dialog.findAll(n=>n.tag==='button' && n.textContent===s)[0];
    return {dialog,menus,requests,byClass,byId,byText,window,select:r=>treeOptions.onSelect(r),tree:()=>treeOptions,
        closed:()=>closed,changeAccount:()=>{account='different';},complete:()=>resolve({status:'Preview only'}),
        submit:()=>dialog.findAll(n=>n.tag==='form')[0].fire('submit')};
}

for (const mode of ['system','group','place']) test(`${mode}: shared compact layout and section policies`, () => {
    const t=setup(mode), title='Add '+mode[0].toUpperCase()+mode.slice(1);
    assert.equal(t.byId('member-add-overlay-title').textContent,title);
    assert.equal(t.byClass('member-add-dialog-tree')[0].getAttribute('aria-label'),title+' to:');
    assert.deepEqual(t.menus.map(x=>x.options.layout),['section','section']);
    assert.deepEqual(t.byClass('member-header-menu-note').map(n=>n.textContent),['Who can see you.','What are you allowed to do.']);
    assert.deepEqual(t.byClass('member-add-dialog-actions')[0].children.map(n=>n.textContent),['Save','Cancel']);
    assert.equal(t.byId('member-add-overlay-name').hidden,true);
    assert.equal(t.byId('member-add-overlay-description').hidden,true);
    assert.equal(t.dialog.findAll(n=>n.tag==='input' && n.type==='color').length,0);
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
    const pending=t.submit(); assert.equal(t.byText('Save').disabled,true);
    await t.submit(); assert.equal(t.requests.length,1);
    assert.deepEqual(t.requests[0],{kind:'place',request:{displayName:'Orange Fox',description:'Description',color:'#3aa655',visibility:'inherit',permission:'editor',destination:{objectType:'group',objectId:'g',pathKey:'g',anchorName:'Group A'}}});
    t.complete(); await pending;
    assert.equal(t.byClass('member-add-dialog-status')[0].textContent,'Preview only');
    assert.equal(t.byText('Save').disabled,false);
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
