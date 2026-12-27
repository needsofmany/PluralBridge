const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../src/js/relationship-dialog.js'), 'utf8');
const policyScript = fs.readFileSync(path.join(__dirname, '../src/js/policy-dropdown.js'), 'utf8');
const treeScript = fs.readFileSync(path.join(__dirname, '../src/js/dialog-tree.js'), 'utf8');

// Host/DOM adapter: intentionally small; exercises the actual dialog event handlers and
// policy choice definitions without a browser or database.
class Node {
    constructor(tag) {
        this.tag = tag; this.children = []; this.dataset = {}; this.className = ''; this.listeners = {};
        this.attrs = {}; this.open = false; this.disabled = false; this.hidden = false;
        this.style = { setProperty: (key, value) => { this.style[key] = value; } };
        this.classList = {
            contains: key => this.className.split(/\s+/).includes(key),
            add: key => this.classList.toggle(key, true),
            toggle: (key, force) => {
                const classes = new Set(this.className.split(/\s+/).filter(Boolean));
                if (force) classes.add(key); else classes.delete(key);
                this.className = Array.from(classes).join(' ');
            }
        };
    }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    appendChild(node) { node.parentElement = this; this.children.push(node); return node; }
    setAttribute(key, value) {
        this.attrs[key] = String(value);
        if (key === 'class') this.className = String(value);
        if (key === 'data-path-key') this.dataset.pathKey = String(value);
    }
    getAttribute(key) { return this.attrs[key] ?? null; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    removeAttribute(key) { delete this.attrs[key]; }
    addEventListener(key, fn) { this.listeners[key] = fn; }
    querySelectorAll(selector) {
        const match = node => selector.startsWith('.') ? node.classList.contains(selector.slice(1)) : node.tag === selector;
        return this.children.flatMap(node => [...(match(node) ? [node] : []), ...node.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    replaceWith(node) { const parent=this.parentElement; parent.children[parent.children.indexOf(this)]=node; node.parentElement=parent; }
    focus() { this.focused = true; }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
    close() { this.open = false; }
    showModal() { this.initialFlags = this.querySelectorAll('input').map(node => [node.name, node.checked]); this.open = true; }
}

const inherit = {visibilityMode:'inherit',visibilityTypeId:null,permissionMode:'inherit',permissionCode:null};
const explicit = {visibilityMode:'explicit',visibilityTypeId:2,permissionMode:'explicit',permissionCode:'editor'};
const row = (objectType, objectId, pathKey, parentPathKey = null) => ({objectType, objectId, pathKey, parentPathKey, anchorName:objectId, nodeLabel:objectId+' (old inline suffix)'});
const a = row('system','A','a'), b = row('system','B','b'), c = row('system','C','c'), d = row('system','D','d');
const group = row('group','G','g','a'), m = row('member','M','m','a'), mAlias = row('member','M','mg','g'), n = row('member','N','n','b'), nAlias = row('member','N','ng','g');
const allRows = [a,b,c,d,group,m,mAlias,n,nAlias];
const endpoint = r => {
    const anchor = r.objectType === 'member' ? allRows.find(p => p.pathKey === r.parentPathKey) : r;
    const branch = anchor === group ? 'group:G,system:A' : anchor.objectType + ':' + anchor.objectId;
    return {objectType:r.objectType,objectId:r.objectId,anchorObjectType:anchor.objectType,anchorObjectId:anchor.objectId,branch};
};
const outgoing = (target, type, policy = explicit) => ({target:endpoint(target),relationshipTypeCode:type,anchorRelationshipId:'rel-'+type+'-'+target.objectId,policy});
const source = (r, edges = []) => ({source:endpoint(r),myself:{objectType:r.objectType,objectId:r.objectId,objectName:r.objectId,isEvolving:r===a,isUnknown:false,isArchived:r===b,policy:r===a?explicit:inherit},outgoing:edges});
const detail = (r, other, labelText, relationshipRowRank, isIncoming=false) => ({objectType:r.objectType,objectId:r.objectId,otherObjectType:other?.objectType??null,otherObjectId:other?.objectId??null,labelText,relationshipRowRank,isIncoming,relationshipTypeCode:labelText.split(/->|<-/)[0],fieldName:labelText.split(/->|<-/)[0],anchorRelationshipId:other?'rel-'+labelText.split(/->|<-/)[0]+'-'+(isIncoming?r:other).objectId:null});
function fixture() {
    return {selection:{newRelationshipPolicy:inherit,sources:[source(a,[outgoing(b,'related')]),source(b,[outgoing(c,'sibling'),outgoing(a,'associated')]),source(c),source(group),source(m,[outgoing(n,'friend')]),source(mAlias,[outgoing(n,'friend')]),source(n),source(nAlias)],
        relationshipRows:[detail(a,b,'related->B',2),detail(a,b,'associated<-B',1,true),detail(b,a,'related<-A',1,true),detail(b,c,'sibling->C',2),detail(b,a,'associated->A',3),detail(c,b,'sibling<-B',1,true),detail(m,n,'friend->N',1),detail(n,m,'friend<-M',1,true)]}};
}
function definitionFixture(type) {
    const names = type === 1 ? ['Evolving','Unknown','Archived'] : ['None','Friend','Sibling','Associated','Related'];
    const customFields = names.map((fieldName,index)=>({
        customFieldId:'11111111-1111-4111-8111-'+String(type*100+index+1).padStart(12,'0'),
        customFieldTypeCode:type,fieldName,description:null,rank:index+1,
        accountId:null,objectId:null,objectType:null
    }));
    return {count:customFields.length,customFields};
}
function setup(initial = a, definitionOptions = {}) {
    const body = new Node('body'), alerts = [], menus = [], renders = {};
    let saveResolve, saveReject, saves = [], refreshes = [];
    let resolve, reject, requestSignal, requestBody, count = 0, account = 'acct', dialog, controller;
    const definitionRequests = [], definitionPending = new Map();
    const window = {alert: msg => alerts.push(msg), PluralBridge:{apiClient:{
        fetchJson: (url, options) => {
            definitionRequests.push({url,signal:options.signal});
            const type = Number(url.split('=').at(-1));
            if (![1,2].includes(type)) return Promise.reject(new Error('Unexpected definition request'));
            if (definitionOptions.defer) return new Promise((resolve,reject)=>definitionPending.set(type,{resolve,reject}));
            return Promise.resolve(definitionOptions[type] ?? definitionFixture(type));
        }, readRelationshipDialog: (request, signal) => {
        count++; requestBody=request; requestSignal=signal; return new Promise((res,rej)=>{resolve=res;reject=rej;});
    }, saveRelationshipDialog: request => { saves.push(JSON.parse(JSON.stringify(request))); return new Promise((res,rej)=>{saveResolve=res;saveReject=rej;}); }}}};
    const context = vm.createContext({window, document:{body,createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t)}, AbortController});
    vm.runInContext(policyScript, context); vm.runInContext(treeScript, context); vm.runInContext(script, context);
    const treeModule = window.PluralBridge.dialogTree;
    const host = {
        readMapSnapshot:()=>({rows:allRows,accountId:'acct',selectedPathKey:initial?.pathKey}), currentAccountId:()=>account,
        containingAnchor:()=>initial,createTreeExpansion:rows=>{const expansion=treeModule.createTreeExpansion(rows);treeModule.setTreeFullyOpen(expansion,true);return expansion;},setOpener(){},setController:c=>controller=c,setDialog:d=>dialog=d,
        refreshAfterSave(key){refreshes.push(key);},
        closeDialog(){controller.abort();dialog.close();dialog.remove();}, policyChoices:window.PluralBridge.policyDropdown.policyChoices,
        createPolicyDropdown(options){const root=new Node('div'), button=new Node('button'), value=new Node('span');value.className='member-policy-value';root.append(button,value);
            const menu={root,options,value,button,refresh(){value.textContent=options.getValue();},close(){}};menus.push(menu);return menu;},
        renderDialogTree(tree,rows,exp,options){renders[tree.attrs['aria-label']]=(renders[tree.attrs['aria-label']]||0)+1;
            treeModule.renderDialogTree(tree,rows,exp,options);
        }
    };
    window.PluralBridge.relationshipDialog.present(host,null);
    const buttons=()=>dialog.querySelectorAll('button');
    const input=key=>dialog.querySelectorAll('input').find(n=>n.name===key||n.value===key);
    const tree=side=>dialog.querySelectorAll('.member-relationship-tree')[side==='source'?0:1];
    const treeButton=(side,key)=>tree(side).querySelectorAll('.member-system-node-button').find(n=>n.dataset.pathKey===key);
    return {body,alerts,menus,dialog,host,resolve,reject,saves,refreshes,
        definitionRequests,resolveDefinitions:(type,payload=definitionFixture(type))=>definitionPending.get(type).resolve(payload),
        rejectDefinitions:(type,error)=>definitionPending.get(type).reject(error),
        submit:()=>dialog.querySelectorAll("form")[0].listeners.submit({preventDefault(){}}),
        saveResolve:value=>saveResolve(value),saveReject:error=>saveReject(error),requestSignal,requestBody,renders,changeAccount:()=>account='new',count:()=>count,
        tab:t=>buttons().find(n=>n.textContent===t).listeners.click(),select:(side,key)=>treeButton(side,key).listeners.click(),tree,treeButton,input,
        edit:(key,value)=>{const node=input(key);node.checked=value;node.listeners.change();},policy:(tab,kind,value)=>menus[(tab==='myself'?0:2)+(kind==='visibility'?0:1)].options.setValue(value),
        value:(tab,kind)=>menus[(tab==='myself'?0:2)+(kind==='visibility'?0:1)].options.getValue(),
        policyDisabled:(tab,kind)=>menus[(tab==='myself'?0:2)+(kind==='visibility'?0:1)].button.disabled,
        status:()=>dialog.querySelectorAll('.member-add-dialog-status')[0].textContent,
        save:()=>buttons().find(n=>n.textContent==='Save'),cancel:()=>buttons().find(n=>n.textContent==='Cancel').listeners.click(),
        toggle:side=>dialog.querySelectorAll('.member-relationship-tree-visibility')[side==='source'?0:1],
        details:(side,key)=>tree(side).querySelectorAll('.member-relationship-tree-line').filter(n=>n.dataset.endpointPathKey===key),
        expand:(side,key)=>tree(side).querySelectorAll('.member-system-tree-toggle').find(n=>n.dataset.pathKey===key).listeners.click(),treeModule};
}
const flush = () => new Promise(resolve=>setImmediate(resolve));
async function opened(initial = a, payload = fixture()) {const s=setup(initial);s.resolve(payload);await flush();assert.equal(s.dialog.open,true,s.alerts.join(';'));return s;}
const selected = (s,side,key) => s.treeButton(side,key).classList.contains('is-active');
const dirty = n => n.classList.contains('pb-control-modified');
const rowDirty = n => n.classList.contains('is-relationship-dirty');
const relationshipLine = (s,side,key,label) => s.details(side,key).find(n=>n.textContent===label);
const assertNoRectangles = s => assert.equal(s.dialog.querySelectorAll('.pb-control-modified').length,0);
const changesSection = s => s.dialog.querySelectorAll('.member-relationship-changes')[0];
const changesToggle = s => s.dialog.querySelectorAll('.member-relationship-changes-toggle')[0];
function changesEntries(s) {
    const subjects=s.dialog.querySelectorAll('.member-relationship-change-subject');
    return s.dialog.querySelectorAll('.member-relationship-change-row').map((row,i)=>({
        subject:subjects[i].textContent,
        original:row.children[0].children.map(n=>n.textContent),
        proposed:row.children[1].children.map(n=>n.textContent)
    }));
}
test('changes table groups actual Myself changes and removes reverted fields or entire entries',async()=>{
    const s=await opened();assert.equal(changesSection(s).hidden,true);
    assert.deepEqual(s.dialog.querySelectorAll('th').map(n=>n.textContent),['Original','Proposed']);
    s.edit('unknown',true);s.policy('myself','visibility','1');s.select('source','b');
    assert.deepEqual(changesEntries(s),[{subject:'System: A',original:['Unknown: No','Visible to: Trusted friends'],proposed:['Unknown: Yes','Visible to: Only you']}]);
    s.select('source','a');s.edit('unknown',false);
    assert.deepEqual(changesEntries(s)[0].proposed,['Visible to: Only you']);
    s.policy('myself','visibility','2');assert.equal(changesSection(s).hidden,true);assert.deepEqual(changesEntries(s),[]);
});
test('changes audit covers new, removed and policy-only directional relationships without claiming absent policies',async()=>{
    const s=await opened(c);s.tab('Another');s.select('target','b');s.edit('associated',true);s.policy('another','permission','manager');
    assert.deepEqual(changesEntries(s)[0],{subject:'System: C \u2192 System: B',original:['Relationship: None'],proposed:['Relationship: Associated','Visible to: Inherit','Permissions: Manager']});
    s.select('source','b');s.select('target','c');s.edit('none',true);
    assert.deepEqual(changesEntries(s)[1],{subject:'System: B \u2192 System: C',original:['Relationship: Sibling','Visible to: Trusted friends','Permissions: Editor'],proposed:['Relationship: None']});
    assert.equal(s.dialog.querySelectorAll('.member-add-dialog-title')[0].textContent,'Relationship Editor: System: B and System: C');
    assert.equal(s.dialog.querySelectorAll('.member-relationship-preview').length,0);
    s.edit('sibling',true);s.policy('another','permission','viewer');
    assert.deepEqual(changesEntries(s)[1],{subject:'System: B \u2192 System: C',original:['Relationship: Sibling','Permissions: Editor'],proposed:['Relationship: Sibling','Permissions: Viewer']});
    s.policy('another','permission','editor');s.select('source','c');s.edit('none',true);assert.equal(changesSection(s).hidden,true);
});
test('More and Less show complete net changes across selections without duplicate occurrences',async()=>{
    const s=await opened(m);s.edit('unknown',true);s.select('source','mg');s.edit('evolving',true);
    s.select('source','a');s.edit('unknown',true);s.select('source','b');s.edit('unknown',true);
    s.tab('Another');s.select('target','c');s.edit('associated',true);
    const toggle=changesToggle(s);assert.equal(toggle.hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(changesEntries(s).length,2);
    toggle.listeners.click();assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(changesEntries(s).length,4);
    assert.equal(changesEntries(s).filter(e=>e.subject==='Member: M').length,1);
    s.select('source','c');assert.equal(changesEntries(s).length,4);toggle.listeners.click();assert.equal(changesEntries(s).length,2);
    assert.equal(s.count(),1);assert.equal(s.save().disabled,false);
});

test('directional dirty relationship colors both endpoints in both trees without affecting the reverse edge',async()=>{
    const s=await opened();s.tab('Another');s.edit('sibling',true);
    for(const side of ['source','target']){
        assert.equal(rowDirty(s.treeButton(side,'a')),true);
        assert.equal(rowDirty(s.treeButton(side,'b')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'a','sibling->B')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'b','sibling<-A')),true);
        assert.equal(relationshipLine(s,side,'a','related->B'),undefined);
        assert.equal(relationshipLine(s,side,'b','related<-A'),undefined);
        assert.equal(rowDirty(relationshipLine(s,side,'a','associated<-B')),false);
        assert.equal(rowDirty(relationshipLine(s,side,'b','associated->A')),false);
    }
    assertNoRectangles(s);s.select('source','b');s.select('target','a');s.policy('another','visibility','3');
    assert.equal(rowDirty(relationshipLine(s,'source','a','associated<-B')),true);
    s.policy('another','visibility','2');assert.equal(rowDirty(relationshipLine(s,'source','a','associated<-B')),false);
    s.select('source','a');s.edit('related',true);
    assert.equal(rowDirty(relationshipLine(s,'source','a','related->B')),false);assertNoRectangles(s);
});
test('dirty relationship color survives hiding, re-expanding, navigation and staged removal',async()=>{
    const s=await opened(m);s.tab('Another');s.policy('another','permission','viewer');
    for(const side of ['source','target'])for(const key of ['m','mg'])assert.equal(rowDirty(relationshipLine(s,side,key,'friend->N')),true);
    s.toggle('source').listeners.click();assert.equal(s.details('source','m').length,0);s.toggle('source').listeners.click();
    assert.equal(rowDirty(relationshipLine(s,'source','mg','friend->N')),true);
    s.expand('source','a');s.expand('source','a');assert.equal(rowDirty(relationshipLine(s,'source','m','friend->N')),true);
    s.edit('none',true);assert.equal(relationshipLine(s,'target','n','friend<-M'),undefined);
    assert.equal(relationshipLine(s,'source','mg','friend->N'),undefined);assert.equal(rowDirty(s.treeButton('target','n')),true);
    s.select('source','mg');s.edit('friend',true);s.policy('another','permission','editor');
    assert.equal(rowDirty(relationshipLine(s,'target','ng','friend<-M')),false);assertNoRectangles(s);
});
test('Myself drafts color the anchor or member name in both trees until fully reverted',async()=>{
    const s=await opened(m);s.edit('unknown',true);s.policy('myself','permission','viewer');
    for(const side of ['source','target'])for(const key of ['m','mg'])assert.equal(rowDirty(s.treeButton(side,key)),true);
    s.select('source','a');assert.equal(rowDirty(s.treeButton('source','a')),false);assertNoRectangles(s);
    s.select('source','mg');s.edit('unknown',false);assert.equal(rowDirty(s.treeButton('source','m')),true);
    s.policy('myself','permission','inherit');assert.equal(rowDirty(s.treeButton('source','m')),false);assertNoRectangles(s);
});
test('Myself flag rows update dynamically for all aliases and restore original stored labels',async()=>{
    const data=fixture();
    data.selection.relationshipRows.push({...detail(a,null,'Growing',3),relationshipTypeCode:'evolving',fieldName:'Growing'});
    const s=await opened(a,data);s.edit('evolving',false);
    for(const side of ['source','target'])assert.equal(relationshipLine(s,side,'a','Growing'),undefined);
    s.edit('evolving',true);assert.equal(rowDirty(relationshipLine(s,'source','a','Growing')),false);
    s.select('source','m');s.edit('evolving',true);s.edit('unknown',true);
    for(const side of ['source','target'])for(const key of ['m','mg']){
        assert.equal(rowDirty(relationshipLine(s,side,key,'Growing')),true);
        assert.equal(rowDirty(relationshipLine(s,side,key,'unknown')),true);
    }
    s.select('source','mg');s.edit('evolving',false);s.edit('unknown',false);
    assert.equal(relationshipLine(s,'source','m','Growing'),undefined);
    assert.equal(hasUnsaved(s),false);
});
test('pending rows update while hidden; policy-only edits retain original labels and avoid rebuilding',async()=>{
    const data=fixture();const original=data.selection.relationshipRows.find(r=>r.labelText==='related->B');
    original.labelText='Connected->B';original.fieldName='Connected';
    const s=await opened(a,data);s.tab('Another');const renders={...s.renders};
    s.policy('another','permission','viewer');assert.deepEqual(s.renders,renders);
    assert.equal(rowDirty(relationshipLine(s,'source','a','Connected->B')),true);
    s.toggle('target').listeners.click();s.edit('sibling',true);assert.equal(s.details('target','b').length,0);
    s.toggle('target').listeners.click();assert.equal(rowDirty(relationshipLine(s,'target','b','sibling<-A')),true);
    s.edit('related',true);assert.equal(rowDirty(relationshipLine(s,'source','a','Connected->B')),true);
    s.policy('another','permission','editor');assert.equal(rowDirty(relationshipLine(s,'source','a','Connected->B')),false);
    assert.equal(data.selection.relationshipRows.find(r=>r===original).labelText,'Connected->B');assert.equal(s.count(),1);
});
test('new pair immediately appears red under both endpoint names in both trees',async()=>{
    const s=await opened();s.tab('Another');s.select('target','c');s.edit('associated',true);
    assert.equal(hasUnsaved(s),true);assert.equal(s.dialog.querySelectorAll('.is-relationship-dirty').length,8);assertNoRectangles(s);
    for(const side of ['source','target']){
        for(const key of ['a','c'])assert.equal(rowDirty(s.treeButton(side,key)),true);
        assert.equal(rowDirty(relationshipLine(s,side,'a','associated->C')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'c','associated<-A')),true);
    }
    assert.equal(s.details('source','a').length,3);s.edit('none',true);assert.equal(hasUnsaved(s),false);
    assert.equal(s.details('source','a').length,2);assert.equal(relationshipLine(s,'target','c','associated<-A'),undefined);
    assert.equal(s.dialog.querySelectorAll('.is-relationship-dirty').length,0);
});
test('C to B new relationship and B to C existing relationship both keep endpoint names red until all edits revert',async()=>{
    const s=await opened(c);s.tab('Another');s.select('target','b');s.edit('associated',true);
    for(const side of ['source','target'])for(const key of ['b','c'])assert.equal(rowDirty(s.treeButton(side,key)),true);
    assert.equal(s.treeButton('target','c').disabled,true);
    assert.equal(rowDirty(relationshipLine(s,'source','b','sibling->C')),false);
    s.select('source','b');s.select('target','c');s.edit('associated',true);
    for(const side of ['source','target']){
        assert.equal(rowDirty(relationshipLine(s,side,'b','associated->C')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'c','associated<-B')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'c','associated->B')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'b','associated<-C')),true);
    }
    s.edit('sibling',true);assert.equal(rowDirty(s.treeButton('source','b')),true);
    s.select('source','c');s.select('target','b');s.edit('none',true);
    assert.equal(s.dialog.querySelectorAll('.is-relationship-dirty').length,0);
});
test('stored relationship identity matches both rows even when direction property is absent',async()=>{
    const payload=fixture();for(const r of payload.selection.relationshipRows)delete r.isIncoming;
    const s=await opened(a,payload);s.tab('Another');s.edit('sibling',true);
    for(const side of ['source','target']){
        assert.equal(rowDirty(relationshipLine(s,side,'a','sibling->B')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'b','sibling<-A')),true);
        assert.equal(rowDirty(relationshipLine(s,side,'a','associated<-B')),false);
    }
});
const unsaved = s => s.dialog.querySelectorAll('.member-card-unsaved-indicator')[0];
const hasUnsaved = s => {
    const indicator=unsaved(s), visible=indicator.classList.contains('is-visible');
    assert.equal(indicator.getAttribute('aria-hidden'),String(!visible));
    return visible;
};

test('dialog footer order and indicator remain clean during navigation and tree visibility changes',async()=>{
    const s=await opened();
    const footer=s.dialog.querySelectorAll('.member-add-dialog-actions')[0];
    assert.deepEqual(footer.children.map(n=>n.textContent),['Unsaved changes','Cancel','Save']);
    assert.equal(hasUnsaved(s),false);assert.equal(s.save().disabled,true);
    s.tab('Another');s.select('target','c');s.select('source','b');s.select('target','a');
    s.toggle('source').listeners.click();s.expand('target','a');s.tab('Myself');
    assert.equal(hasUnsaved(s),false);
});
test('global indicator follows all object drafts and clears only when the last change is reverted',async()=>{
    const s=await opened();s.edit('unknown',true);assert.equal(hasUnsaved(s),true);
    s.select('source','b');assert.equal(hasUnsaved(s),true);assert.equal(dirty(s.input('unknown')),false);
    s.policy('myself','visibility','1');s.select('source','a');s.edit('unknown',false);
    assert.equal(hasUnsaved(s),true);s.select('source','b');s.policy('myself','visibility','inherit');
    assert.equal(hasUnsaved(s),false);assert.equal(s.save().disabled,true);s.cancel();assert.equal(s.dialog.open,false);
    const fresh=await opened();assert.equal(hasUnsaved(fresh),false);
});
test('existing pair changes and object changes are aggregated across both tabs and sources',async()=>{
    const s=await opened();s.edit('unknown',true);s.tab('Another');s.edit('sibling',true);
    s.policy('another','visibility','3');s.select('target','c');assert.equal(hasUnsaved(s),true);
    s.select('source','b');s.select('target','a');assert.equal(hasUnsaved(s),true);
    s.select('source','a');s.select('target','b');s.edit('related',true);assert.equal(hasUnsaved(s),true);
    s.policy('another','visibility','2');assert.equal(hasUnsaved(s),true);
    s.tab('Myself');s.edit('unknown',false);assert.equal(hasUnsaved(s),false);
});
test('cancelled new relationship is clean; removal and existing policy changes are dirty',async()=>{
    const s=await opened();s.tab('Another');s.select('target','c');s.edit('associated',true);
    s.policy('another','permission','manager');assert.equal(hasUnsaved(s),true);
    s.edit('none',true);assert.equal(hasUnsaved(s),false);
    s.edit('associated',true);assert.equal(s.value('another','permission'),'manager');assert.equal(hasUnsaved(s),true);
    s.edit('none',true);s.select('target','b');s.edit('none',true);assert.equal(hasUnsaved(s),true);
    s.edit('related',true);assert.equal(hasUnsaved(s),false);
    s.policy('another','permission','viewer');assert.equal(hasUnsaved(s),true);
    s.policy('another','permission','editor');assert.equal(hasUnsaved(s),false);
});
test('duplicate member occurrences share the same dirty state',async()=>{
    const s=await opened(m);s.edit('unknown',true);s.select('source','mg');
    assert.equal(hasUnsaved(s),true);s.edit('unknown',false);assert.equal(hasUnsaved(s),false);
    s.tab('Another');s.edit('related',true);s.select('target','ng');
    assert.equal(hasUnsaved(s),true);s.edit('friend',true);assert.equal(hasUnsaved(s),false);
});

test('initial read finishes before modal visibility; one relationship read and two global definition reads; Save disabled', async()=>{
    const s=setup();assert.equal(s.dialog.open,false);assert.equal(s.body.children.length,0);assert.equal(s.count(),1);
    assert.equal(s.requestBody.occurrences.length,allRows.length);
    assert.deepEqual(s.definitionRequests.map(r=>r.url),[
        '/api/me/custom-fields?customFieldTypeCode=1','/api/me/custom-fields?customFieldTypeCode=2']);
    assert.ok(s.definitionRequests.every(r=>r.signal===s.requestSignal));
    s.resolve(fixture());await flush();
    assert.equal(s.dialog.open,true);assert.equal(s.dialog.initialFlags.find(([name])=>name==='evolving')[1],true);
    assert.equal(s.value('myself','permission'),'editor');assert.equal(s.tree('target').inert,true);assert.equal(s.save().disabled,true);
    assert.equal(selected(s,'target','b'),false);s.tab('Another');assert.equal(selected(s,'target','b'),true);assert.equal(s.input('related').checked,true);assert.equal(s.count(),1);
});
test('Myself changes and policies survive source/target/tab transitions without contaminating another source',async()=>{
    const s=await opened();s.edit('unknown',true);s.policy('myself','permission','viewer');assert.equal(rowDirty(s.treeButton('source','a')),true);assertNoRectangles(s);
    s.select('source','b');assert.equal(s.input('archived').checked,true);assert.equal(s.input('unknown').checked,false);assert.equal(s.value('myself','permission'),'inherit');
    s.tab('Another');assert.equal(s.input('none').disabled,true);s.select('target','c');assert.equal(s.input('sibling').checked,true);
    s.select('source','a');assert.equal(s.input('related').checked,true);s.tab('Myself');assert.equal(s.input('unknown').checked,true);assert.equal(s.value('myself','permission'),'viewer');
    s.edit('unknown',false);assert.equal(dirty(s.input('unknown')),false);s.policy('myself','permission','editor');assert.equal(dirty(s.menus[1].root),false);assert.equal(s.count(),1);
});
test('zero, one, multiple outgoing; selection and pair draft restoration; direction independent',async()=>{
    const s=await opened();s.tab('Another');assert.equal(s.input('related').checked,true);s.edit('sibling',true);s.policy('another','visibility','3');
    s.select('target','c');assert.equal(s.input('none').checked,true);assert.equal(s.policyDisabled('another','visibility'),true);
    s.edit('associated',true);s.policy('another','permission','manager');assert.equal(s.policyDisabled('another','visibility'),false);
    s.select('source','b');assert.match(s.status(),/sibling.*associated/);assert.equal(s.input('related').checked,false);assert.equal(s.input('none').disabled,true);
    s.select('target','a');assert.equal(s.input('associated').checked,true);assert.equal(s.value('another','permission'),'editor');
    s.select('source','c');assert.match(s.status(),/No outgoing relationship/);assert.equal(s.input('none').disabled,true);
    s.select('source','a');assert.equal(selected(s,'target','c'),true);assert.equal(s.input('associated').checked,true);assert.equal(s.value('another','permission'),'manager');
    s.select('target','b');assert.equal(s.input('sibling').checked,true);assert.equal(s.value('another','visibility'),'3');
    s.edit('related',true);s.policy('another','visibility','2');assert.equal(dirty(s.input('related')),false);assert.equal(dirty(s.menus[2].root),false);
    s.edit('none',true);assert.equal(s.policyDisabled('another','permission'),true);s.edit('related',true);assert.equal(s.value('another','visibility'),'2');assert.equal(s.count(),1);
});
test('member occurrences share their directional object pair draft; unreadable and incompatible targets cannot be chosen',async()=>{
    const s=await opened(m);s.tab('Another');assert.equal(s.input('friend').checked,true);assert.equal(selected(s,'target','n'),true);
    assert.equal(s.treeButton('source','d').disabled,true);assert.equal(s.treeButton('target','d').disabled,true);assert.equal(s.treeButton('target','m').disabled,true);assert.equal(s.treeButton('target','mg').disabled,true);assert.equal(s.treeButton('target','a').disabled,true);
    s.select('target','ng');assert.equal(s.input('friend').checked,true);s.edit('related',true);s.select('target','n');assert.equal(s.input('related').checked,true);
    s.select('source','mg');assert.equal(s.input('related').checked,true);s.select('source','d');assert.equal(selected(s,'source','mg'),true);s.select('target','a');assert.equal(selected(s,'target','n'),true);
    s.tab('Myself');assert.equal(s.tree('target').inert,true);s.select('target','ng');s.tab('Another');assert.equal(selected(s,'target','n'),true);assert.equal(s.count(),1);
});
test('disabled and invalid options cannot mutate the model',async()=>{
    const s=await opened();s.tab('Another');s.edit('friend',true);assert.equal(s.input('related').checked,true);s.policy('another','visibility','4');assert.equal(s.value('another','visibility'),'2');
    s.edit('none',true);s.policy('another','permission','owner');assert.equal(s.value('another','permission'),'editor');s.tab('Myself');s.policy('another','permission','owner');assert.equal(s.value('another','permission'),'editor');
});
test('API rejection, malformed payload, unreadable initial source and cancelled/account-switched requests never show a partial modal',async()=>{
    const failed=setup();failed.reject(new Error('failed'));await flush();assert.equal(failed.dialog.open,false);assert.match(failed.alerts[0],/failed/);
    const malformed=setup();malformed.resolve({selection:{sources:[]}});await flush();assert.equal(malformed.dialog.open,false);assert.equal(malformed.alerts.length,1);
    const denied=setup(d);denied.resolve(fixture());await flush();assert.equal(denied.dialog.open,false);assert.match(denied.alerts[0],/unavailable/);
    const cancelled=setup();cancelled.host.closeDialog();assert.equal(cancelled.requestSignal.aborted,true);cancelled.resolve(fixture());await flush();assert.equal(cancelled.dialog.open,false);assert.equal(cancelled.alerts.length,0);
    const switched=setup();switched.changeAccount();switched.resolve(fixture());await flush();assert.equal(switched.dialog.open,false);assert.equal(switched.alerts.length,0);
});
test('unset existing relationship policy is reported without inventing defaults',async()=>{
    const data=fixture();data.selection.sources[0].outgoing[0].policy={...inherit,visibilityMode:'unset'};
    const s=await opened(a,data);s.tab('Another');assert.match(s.status(),/unset policy/);assert.equal(s.input('none').disabled,true);assert.equal(s.policyDisabled('another','visibility'),true);
    s.select('target','c');assert.equal(s.input('none').checked,true);assert.equal(s.value('another','visibility'),'inherit');
});
test('no initial source can select a readable source; policy changes do not rebuild trees',async()=>{
    const s=await opened(null);assert.equal(s.input('evolving').disabled,true);s.select('source','a');assert.equal(s.input('evolving').checked,true);
    s.edit('unknown',true);const previous={...s.renders};s.policy('myself','visibility','1');assert.deepEqual(s.renders,previous);s.cancel();assert.equal(s.dialog.open,false);
});

test('both trees use individual stored rows, ordered and aligned with each occurrence; object labels omit suffixes',async()=>{
    const s=await opened();
    assert.deepEqual(s.details('source','a').map(n=>n.textContent),['associated<-B','related->B']);
    assert.deepEqual(s.details('target','a').map(n=>n.textContent),['associated<-B','related->B']);
    assert.equal(s.details('source','a')[0].style['--system-node-level'],'0');
    assert.equal(s.details('source','m')[0].style['--system-node-level'],'1');
    assert.equal(s.details('source','mg')[0].style['--system-node-level'],'2');
    assert.equal(s.details('source','a')[0].tag,'div');
    assert.equal(s.details('source','a')[0].listeners.click,undefined);
    assert.equal(s.treeButton('source','a').querySelectorAll('.member-tree-node-text')[0].textContent,'System: A');
    assert.equal(a.nodeLabel,'A (old inline suffix)');
});
test('independent explicit buttons preserve selection and collapsed structure during dynamic edits',async()=>{
    const s=await opened();s.tab('Another');s.select('target','b');
    s.expand('source','a');assert.equal(s.treeButton('source','m'),undefined);
    s.toggle('source').listeners.click();assert.equal(s.toggle('source').textContent,'Show relationships');assert.equal(s.details('source','a').length,0);
    assert.equal(s.details('target','a').length,2);assert.equal(selected(s,'source','a'),true);assert.equal(selected(s,'target','b'),true);
    s.toggle('target').listeners.click();assert.equal(s.details('target','a').length,0);
    s.toggle('source').listeners.click();assert.equal(s.details('source','a').length,2);assert.equal(s.treeButton('source','m'),undefined);
    s.toggle('target').listeners.click();assert.equal(s.details('target','a').length,2);
    s.edit('sibling',true);assert.equal(s.details('source','a').some(n=>n.textContent==='sibling->B'),true);
    assert.equal(s.treeButton('source','m'),undefined);assert.equal(selected(s,'target','b'),true);
    assert.equal(s.count(),1);
});
test('missing relationship result set or unauthorized endpoint fails closed',async()=>{
    const missing=fixture();delete missing.selection.relationshipRows;const s=setup();s.resolve(missing);await flush();assert.equal(s.dialog.open,false);
    const denied=fixture();denied.selection.relationshipRows.push(detail(a,d,'related->D',3));const s2=setup();s2.resolve(denied);await flush();assert.equal(s2.dialog.open,false);assert.match(s2.alerts[0],/invalid relationship tree row/);
});
test('shared tree renderer without dialog callbacks retains its original labels and does not render relationship rows',async()=>{
    const s=await opened();const tree=new Node('div');const expansion=s.treeModule.createTreeExpansion(allRows);
    s.treeModule.renderDialogTree(tree,allRows,expansion,{inlineMembers:true});
    assert.equal(tree.querySelectorAll('.member-tree-node-text')[0].textContent,'A (old inline suffix)');
    assert.equal(tree.querySelectorAll('.member-relationship-tree-line').length,0);
});

test("Save sends every net draft once, with original policies and actual occurrence branches", async()=>{
    const s=await opened(m);
    s.edit("unknown",true);s.select("source","mg");s.edit("evolving",true);
    s.tab("Another");s.select("target","ng");s.edit("none",true);
    s.select("source","a");s.select("target","b");s.edit("sibling",true);
    s.select("source","b");s.select("target","a");s.edit("related",true);
    s.tab("Myself");s.edit("unknown",true);s.edit("unknown",false);
    assert.equal(s.save().disabled,false);
    s.submit();s.submit();s.cancel();
    assert.equal(s.saves.length,1);assert.equal(s.dialog.open,true);
    const request=s.saves[0];
    assert.equal(request.myself.length,1);assert.equal(request.other.length,3);
    assert.deepEqual(request.myself[0].source,endpoint(mAlias));
    assert.deepEqual(request.myself[0].expected,{isEvolving:false,isUnknown:false,isArchived:false});
    assert.deepEqual(request.myself[0].state,{isEvolving:true,isUnknown:true,isArchived:false});
    assert.deepEqual(request.myself[0].expectedPolicy,inherit);
    assert.deepEqual(request.other[0].source,endpoint(mAlias));assert.deepEqual(request.other[0].target,endpoint(nAlias));
    assert.deepEqual(request.other[0].state,{relationshipTypeCode:"none",policy:null});
    assert.deepEqual(request.other[0].expected,{anchorRelationshipId:"rel-friend-N",relationshipTypeCode:"friend",policy:explicit});
    assert.equal(request.other[1].expected.anchorRelationshipId,"rel-related-B");
    assert.equal(request.other[2].expected.anchorRelationshipId,"rel-associated-A");
    s.edit("evolving",true);
    s.saveResolve({selection:{myselfCount:1,otherCount:3}});await flush();
    assert.equal(s.dialog.open,false);assert.deepEqual(s.refreshes,["m"]);
});
test("New relationship uses the database defaults and expects None",async()=>{
    const s=await opened(c);s.tab("Another");s.select("target","a");s.edit("related",true);s.submit();
    assert.deepEqual(s.saves[0].other[0].expected,{anchorRelationshipId:null,relationshipTypeCode:"none",policy:null});
    assert.deepEqual(s.saves[0].other[0].state,{relationshipTypeCode:"related",policy:inherit});
    s.saveResolve({selection:{myselfCount:0,otherCount:1}});await flush();assert.equal(s.dialog.open,false);
});
test("A conflict or uncertain receipt preserves drafts, prevents duplicate writes, and leaves the dialog open",async()=>{
    for (const failure of [Object.assign(new Error("Conflict"),{status:409}),new Error("Network failure"),null]) {
        const s=await opened();s.edit("unknown",true);s.submit();
        if (failure) s.saveReject(failure);else s.saveResolve({selection:{myselfCount:0,otherCount:0}});
        await flush();assert.equal(s.dialog.open,true);assert.equal(hasUnsaved(s),true);assert.equal(s.save().disabled,true);
        assert.match(s.status(),/reopen/i);s.submit();assert.equal(s.saves.length,1);assert.equal(s.refreshes.length,0);
        s.cancel();assert.equal(s.dialog.open,false);
    }
});
test("Known rejection preserves drafts and allows retry",async()=>{
    const s=await opened();s.edit("unknown",true);s.submit();s.saveReject(Object.assign(new Error("Denied"),{status:403}));await flush();
    assert.equal(s.dialog.open,true);assert.equal(s.save().disabled,false);assert.equal(hasUnsaved(s),true);assert.match(s.status(),/Denied/);
    s.submit();assert.equal(s.saves.length,2);assert.deepEqual(s.saves[0],s.saves[1]);
    s.saveResolve({selection:{myselfCount:1,otherCount:0}});await flush();assert.equal(s.dialog.open,false);
});

test('Relationships dropdown opens the editor; Add item contains only creation actions', () => {
    const toolbarScript = fs.readFileSync(path.join(__dirname, '../src/js/member-toolbar.js'), 'utf8');
    const document = {createElement:t=>{const n=new Node(t);n.style.removeProperty=k=>delete n.style[k];return n;},
        createElementNS:(_,t)=>new Node(t),addEventListener(){}};
    const window = {PluralBridge:{},addEventListener(){}};
    const context = vm.createContext({window,document,AbortController});
    vm.runInContext(treeScript,context);vm.runInContext(toolbarScript,context);
    let calls=0, adds=0;
    const toolbar=window.PluralBridge.memberToolbar.createMemberToolbar({toggleAddRelationship(){calls++;},toggleAddMember(){adds++;}});
    const menu=toolbar.querySelector('.member-toolbar-add-menu');
    const trigger=menu.querySelector('summary');
    assert.equal(trigger.classList.contains('member-toolbar-button'),true);
    assert.equal(trigger.getAttribute('aria-label'),'Add item');
    assert.equal(trigger.getAttribute('aria-haspopup'),'menu');
    assert.equal(trigger.children[0].className,'member-toolbar-icon');
    assert.equal(trigger.children[0].querySelector('path').getAttribute('d'),'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7V4z');
    assert.equal(trigger.children[1].textContent,'Add item');
    assert.ok(trigger.children[2].classList.contains('member-toolbar-add-chevron'));
    const options=menu.querySelectorAll('.member-toolbar-add-option');
    assert.deepEqual(options.map(n=>n.querySelector('span').textContent),['Member','System','Group','Place']);
    const relationships=toolbar.querySelector('.member-toolbar-relationships-menu');
    assert.ok(relationships);assert.equal(menu.contains(relationships),false);
    assert.equal(menu.parentElement.children.indexOf(relationships),menu.parentElement.children.indexOf(menu)+1);
    const relationshipTrigger=relationships.querySelector('summary');
    assert.equal(relationshipTrigger.querySelector('.member-toolbar-label').textContent,'Relationships');
    assert.ok(relationshipTrigger.classList.contains('member-toolbar-button'));
    assert.ok(relationshipTrigger.querySelector('.member-toolbar-add-chevron'));
    const filters=relationships.querySelectorAll('.member-toolbar-relationship-filter');
    assert.deepEqual(filters.map(n=>n.querySelector('span').textContent),['My relationships (me -> ?)','Relationships to me (me <- ?)']);
    for(const filter of filters){assert.equal(filter.querySelector('input').checked,true);assert.equal(filter.querySelector('input').disabled,true);}
    const editor=relationships.querySelector('button');
    assert.equal(editor.querySelector('span').textContent,'Editor');
    assert.equal(editor.disabled,false);assert.ok(editor.querySelector('svg'));
    menu.open=true;relationships.open=true;relationships.listeners.toggle();
    assert.equal(menu.open,false);assert.equal(relationshipTrigger.getAttribute('aria-expanded'),'true');
    editor.listeners.click();assert.equal(calls,1);assert.equal(relationships.open,false);
    assert.equal(relationshipTrigger.getAttribute('aria-expanded'),'false');assert.equal(relationshipTrigger.focused,true);
    menu.open=true;options[0].listeners.click();assert.equal(adds,1);assert.equal(calls,1);assert.equal(menu.open,false);
    const inactive=window.PluralBridge.memberToolbar.createMemberToolbar({});
    const disabled=inactive.querySelector('.member-toolbar-relationships-menu').querySelector('button');
    assert.equal(disabled.disabled,true);disabled.listeners.click();assert.equal(calls,1);
});
test('Add item and Relationships share the filled toolbar command style and dropdown direction', () => {
    const css=fs.readFileSync(path.join(__dirname,'../src/css/members.css'),'utf8');
    const command=css.match(/\.member-toolbar-button\s*\{([^}]+)\}/)[1];
    assert.match(command,/background:\s*var\(--pb-button-bg\)/);
    assert.match(command,/color:\s*var\(--pb-button-text\)/);
    assert.match(command,/box-sizing:\s*border-box/);
    assert.match(command,/min-height:\s*1\.6rem/);
    assert.doesNotMatch(css,/\.member-toolbar-button\.member-toolbar-add-trigger/);
    const closed=css.match(/^\.member-toolbar-add-chevron\s*\{([^}]+)\}/m);
    assert.ok(closed);assert.match(closed[1],/transform:\s*rotate\(0deg\)/);
    const open=css.match(/^\.member-toolbar-add-menu\[open\] > \.member-toolbar-add-trigger \.member-toolbar-add-chevron,\s*\.member-toolbar-relationships-menu\[open\] > \.member-toolbar-add-trigger \.member-toolbar-add-chevron\s*\{([^}]+)\}/m);
    assert.ok(open);assert.match(open[1],/transform:\s*rotate\(90deg\)/);
});
test('Relationship Editor title follows Myself and Another without implying creation', async()=>{
    const s=await opened(); const title=()=>s.dialog.querySelector('.member-add-dialog-title').textContent;
    assert.equal(title(),'Relationship Editor: System: A (evolving)');
    s.tab('Another');assert.equal(title(),'Relationship Editor: System: A (related->B)');
    s.edit('none',true);assert.equal(title(),'Relationship Editor: System: A and System: B');
    s.tab('Myself');assert.equal(title(),'Relationship Editor: System: A (evolving)');
});
test('Close button uses a symmetric centered icon and retains its accessible close action', async()=>{
    const s=await opened();
    const button=s.dialog.querySelector('.member-add-dialog-close');
    assert.equal(button.getAttribute('aria-label'),'Close');
    assert.equal(button.type,'button');
    const icon=button.querySelector('svg');
    assert.equal(icon.getAttribute('viewBox'),'0 0 16 16');
    assert.equal(icon.getAttribute('width'),'14');
    assert.equal(icon.getAttribute('height'),'14');
    assert.equal(icon.getAttribute('aria-hidden'),'true');
    assert.equal(icon.querySelector('path').getAttribute('d'),'M3 3l10 10M13 3L3 13');
    button.listeners.click();
    assert.equal(s.dialog.open,false);
});

// Step 35: global relationship catalog integration. Exercise the same dialog and
// API boundary as the existing relationship editor regression suite.
const choiceLabels = (s,tab) => s.dialog.querySelectorAll('.member-relationship-tab-panel')
    [tab==='myself'?0:1].querySelectorAll('.member-relationship-choice').map(label=>label.querySelector('span').textContent);
const choiceCodes = (s,tab) => s.dialog.querySelectorAll('.member-relationship-tab-panel')
    [tab==='myself'?0:1].querySelectorAll('input').map(input=>tab==='myself'?input.name:input.value);
test('global catalog renders all three Myself flags and all five Other choices',async()=>{
    const s=await opened();
    assert.deepEqual(choiceLabels(s,'myself'),['Evolving','Unknown','Archived']);
    assert.deepEqual(choiceLabels(s,'another'),['None','Friend','Sibling','Associated','Related']);
    assert.equal(s.input('evolving').checked,true);
    s.tab('Another');assert.equal(s.input('related').checked,true);
    assert.equal(s.input('friend').parentElement.hidden,true);
    assert.equal(s.input('friend').disabled,true);
});
test('rank and display text are supplied by the definitions, independent of response order',async()=>{
    const one=definitionFixture(1), two=definitionFixture(2);
    one.customFields[0].rank=30;one.customFields[2].rank=0;one.customFields[1].fieldName='UNKNOWN';
    two.customFields[0].rank=50;two.customFields[4].rank=0;two.customFields[2].fieldName='SIBLING';
    one.customFields.reverse();two.customFields.reverse();
    const s=setup(a,{1:one,2:two});s.resolve(fixture());await flush();
    assert.equal(s.dialog.open,true,s.alerts.join(';'));
    assert.deepEqual(choiceCodes(s,'myself'),['archived','unknown','evolving']);
    assert.deepEqual(choiceLabels(s,'myself'),['Archived','UNKNOWN','Evolving']);
    assert.deepEqual(choiceCodes(s,'another'),['related','friend','sibling','associated','none']);
    assert.deepEqual(choiceLabels(s,'another'),['Related','Friend','SIBLING','Associated','None']);
    s.edit('unknown',true);assert.ok(changesEntries(s)[0].proposed.includes('UNKNOWN: Yes'));
    s.tab('Another');s.edit('sibling',true);
    assert.ok(changesEntries(s)[1].proposed.includes('Relationship: SIBLING'));
    s.submit();
    assert.equal(s.saves[0].myself[0].state.isUnknown,true);
    assert.equal(s.saves[0].other[0].state.relationshipTypeCode,'sibling');
    s.saveResolve({selection:{myselfCount:1,otherCount:1}});await flush();
});
test('all reads must complete before any editable modal or relationship control appears',async()=>{
    const s=setup(a,{defer:true});
    s.resolve(fixture());await flush();assert.equal(s.dialog.open,false);
    assert.equal(choiceCodes(s,'myself').length,0);
    s.resolveDefinitions(2);await flush();assert.equal(s.dialog.open,false);
    s.resolveDefinitions(1);await flush();assert.equal(s.dialog.open,true);
    assert.equal(s.input('evolving').checked,true);assert.equal(s.save().disabled,true);
});
test('definitions are global only and loaded once per dialog despite source and tab changes',async()=>{
    const s=await opened();
    s.select('source','m');s.tab('Another');assert.equal(s.input('friend').parentElement.hidden,false);
    assert.equal(s.input('friend').disabled,false);s.select('target','ng');
    s.select('source','a');assert.equal(s.input('friend').parentElement.hidden,true);
    s.tab('Myself');s.select('source','b');s.tab('Another');s.select('target','c');
    assert.equal(s.count(),1);assert.equal(s.definitionRequests.length,2);
    assert.ok(s.definitionRequests.every(r=>!r.url.includes('objectId')&&!r.url.includes('objectType')));
});
test('None remains the non-stored removal sentinel even when ranked last',async()=>{
    const two=definitionFixture(2);two.customFields[0].rank=99;
    const s=setup(a,{2:two});s.resolve(fixture());await flush();assert.equal(s.dialog.open,true);
    s.tab('Another');s.edit('none',true);assert.equal(s.policyDisabled('another','visibility'),true);
    assert.equal(s.policyDisabled('another','permission'),true);s.submit();
    assert.deepEqual(s.saves[0].other[0].state,{relationshipTypeCode:'none',policy:null});
    assert.equal(s.saves[0].other[0].expected.relationshipTypeCode,'related');
    s.saveResolve({selection:{myselfCount:0,otherCount:1}});await flush();
});
test('catalog request failure aborts all reads and never exposes a partial editor',async()=>{
    for(const type of [1,2]) {
        const s=setup(a,{defer:true});s.resolve(fixture());
        s.rejectDefinitions(type,new Error('definition request failed'));await flush();
        assert.equal(s.dialog.open,false);assert.equal(s.body.children.length,0);
        assert.equal(s.requestSignal.aborted,true);assert.match(s.alerts[0],/definition request failed/);
        assert.equal(s.saves.length,0);
    }
});
test('cancellation and account switch while definitions are pending suppress the modal',async()=>{
    for(const switchAccount of [false,true]) {
        const s=setup(a,{defer:true});s.resolve(fixture());s.resolveDefinitions(1);
        if(switchAccount)s.changeAccount();else s.host.closeDialog();
        s.resolveDefinitions(2);await flush();
        assert.equal(s.dialog.open,false);assert.equal(s.body.children.length,0);
        assert.equal(s.alerts.length,0);assert.equal(s.saves.length,0);assert.equal(s.requestSignal.aborted,true);
    }
});

const invalidCatalogs = [
    ['missing Myself definition',1,data=>{data.customFields.pop();data.count--;}],
    ['missing Other definition',2,data=>{data.customFields.pop();data.count--;}],
    ['empty catalog',1,data=>{data.customFields=[];data.count=0;}],
    ['incorrect returned count',2,data=>{data.count++;}],
    ['wrong field type',1,data=>{data.customFields[0].customFieldTypeCode=2;}],
    ['account-scoped definition',2,data=>{data.customFields[0].accountId='private-account';}],
    ['object-scoped definition',1,data=>{data.customFields[0].objectId='private-object';data.customFields[0].objectType='member';}],
    ['missing scope metadata',2,data=>{delete data.customFields[0].accountId;}],
    ['duplicate code',2,data=>{data.customFields[1].fieldName=data.customFields[0].fieldName;}],
    ['duplicate identity',1,data=>{data.customFields[1].customFieldId=data.customFields[0].customFieldId;}],
    ['unrecognized code',2,data=>{data.customFields[1].fieldName='Viewer';}],
    ['invalid identity',1,data=>{data.customFields[0].customFieldId='invalid';}],
    ['zero identity',2,data=>{data.customFields[0].customFieldId='00000000-0000-0000-0000-000000000000';}],
    ['missing global rank',1,data=>{data.customFields[0].rank=null;}],
    ['invalid rank',2,data=>{data.customFields[0].rank=1.5;}]
];
for(const [name,type,mutate] of invalidCatalogs) {
    test('fails closed on '+name,async()=>{
        const data=definitionFixture(type);mutate(data);
        const s=setup(a,{[type]:data});s.resolve(fixture());await flush();
        assert.equal(s.dialog.open,false);assert.equal(s.body.children.length,0);
        assert.equal(s.alerts.length,1);assert.match(s.alerts[0],/Global relationship definitions/);
        assert.equal(s.saves.length,0);assert.equal(s.requestSignal.aborted,true);
    });
}
test('duplicate global identities across Myself and Other fail closed',async()=>{
    const one=definitionFixture(1),two=definitionFixture(2);
    two.customFields[0].customFieldId=one.customFields[0].customFieldId;
    const s=setup(a,{1:one,2:two});s.resolve(fixture());await flush();
    assert.equal(s.dialog.open,false);assert.match(s.alerts[0],/duplicate identities/);
});
test('stored outgoing None is rejected independently of its rank',async()=>{
    const data=fixture();data.selection.sources[0].outgoing[0].relationshipTypeCode='none';
    const two=definitionFixture(2);two.customFields[0].rank=99;
    const s=setup(a,{2:two});s.resolve(data);await flush();
    assert.equal(s.dialog.open,false);assert.match(s.alerts[0],/invalid outgoing relationship/);
});
test('a stored directional row with an unsupported definition fails closed',async()=>{
    const data=fixture();data.selection.relationshipRows[0].relationshipTypeCode='viewer';
    const s=setup();s.resolve(data);await flush();
    assert.equal(s.dialog.open,false);assert.match(s.alerts[0],/invalid relationship tree row/);
});
