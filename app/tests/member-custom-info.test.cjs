const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(repo, name), 'utf8');
const source = read('app/src/js/member-card.js');
const css = read('app/src/css/members.css');

// Execute the actual member-card tab construction, selection listeners,
// panel creation, and panel attachment in a DOM adapter. No API requests.
function section(start, end) {
    const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, start);
    return source.slice(from, to);
}

class Element {
    constructor(tag, document) {
        this.tag = tag;
        this.document = document;
        this.children = [];
        this.attrs = {};
        this.listeners = {};
        this.className = '';
        this.textContent = '';
        this.inert = false;
        this.classList = {
            contains: name => this.className.split(/\s+/).includes(name),
            toggle: (name, enabled) => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                if (enabled) set.add(name); else set.delete(name);
                this.className = [...set].join(' ');
            }
        };
    }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    addEventListener(key, callback) { this.listeners[key] = callback; }
    focus() { this.document.activeElement = this; }
    fire(key, detail = {}) {
        const event = { ...detail, prevented: false, stopped: false,
            preventDefault() { this.prevented = true; },
            stopPropagation() { this.stopped = true; } };
        this.listeners[key]?.(event);
        return event;
    }
    all() { return [this, ...this.children.flatMap(child => child.all())]; }
}
function newDocument() {
    const nodes = [];
    const document = {
        activeElement: null,
        createElement(tag) { const node = new Element(tag, document); nodes.push(node); return node; },
        getElementById(id) { return nodes.find(node => node.id === id) || null; }
    };
    return document;
}
function buildCard(document, sequence, options = {}) {
    const counts = { load:0, refresh:0, saveState:0, localNotes:0 };
    const notesView = {
        element: document.createElement('div'), isComposing: () => false,
        replaceSaved() { counts.localNotes++; },
        refresh() { counts.refresh++; }
    };
    const window = { PluralBridge: { memberSharingSequence: sequence } };
    const build = new Function('document','window','options','counts','notesView', [
        'let customInfoView=null, customInfoControl=null;',
        'const setProfileBusy=()=>{};',
        section('function createMemberCustomInfoView(options) {', '/** Shared GUI for the Member Settings tab'),
        'const noteSession={read:()=>[]};',
        'const ensureNotesLoaded=()=>{counts.load++;};',
        'const updateSaveButtonState=()=>{counts.saveState++;};',
        'const profilePanel=document.createElement("section");',
        'const profileFields=document.createElement("div");',
        'const descriptionRow=document.createElement("div");',
        'const colorRow=document.createElement("div");',
        'const profileFooter=document.createElement("div");',
        section('    const tabSequence = ', '    const profileFields = '),
        section('    const tabContent = ', '    settingsPane.appendChild('),
        section('    tabContent.appendChild(profilePane);','    const jsonBlock = '),
        'return {tabList, cardTabs, tabContent, profilePanel, profileFields, profileFooter, profilePane, notesPane, customInfoPane, settingsPane};'
    ].join('\n'));
    const card = build(document,window,options,counts,notesView);
    return { ...card, counts, document };
}
function checkActive(card, index) {
    card.cardTabs.forEach((tab, i) => {
        const pane = card.document.getElementById(tab.getAttribute('aria-controls'));
        assert.ok(pane);
        assert.equal(tab.getAttribute('aria-selected'), String(i === index));
        assert.equal(tab.tabIndex, i === index ? 0 : -1);
        assert.equal(tab.classList.contains('is-active'), i === index);
        assert.equal(pane.getAttribute('aria-hidden'), String(i !== index));
        assert.equal(pane.inert, i !== index);
        assert.equal(pane.getAttribute('aria-labelledby'), tab.id);
    });
}

test('Expanded member card adds exactly one Custom Info tab before Settings; Profile stays default', () => {
    const card = buildCard(newDocument(), 1);
    assert.deepEqual(card.tabList.children.map(tab => tab.textContent), ['Profile','Notes','Custom Info','Settings']);
    assert.equal(card.tabContent.children[2], card.customInfoPane);
    assert.equal(card.tabContent.children[3], card.settingsPane);
    assert.equal(card.tabContent.children[4], card.profileFooter);
    checkActive(card,0);
});
test('Custom Info preview without live callbacks retains two-column empty state and no mutation controls', () => {
    const card = buildCard(newDocument(), 2);
    const event = card.cardTabs[2].fire('click');
    checkActive(card,2);
    assert.equal(event.prevented,true);
    assert.equal(event.stopped,true);
    const table = card.customInfoPane.children[0].children[0];
    assert.equal(table.tag,'table');
    assert.equal(table.getAttribute('aria-label'),'Member custom information');
    assert.deepEqual(table.children[0].children[0].children.map(cell => [cell.textContent,cell.scope]), [['Field name','col'],['Value','col']]);
    const empty = table.children[1].children[0].children[0];
    assert.equal(empty.colSpan,2);
    assert.equal(empty.textContent,'No custom information loaded.');
    assert.equal(card.customInfoPane.all().filter(el => ['input','textarea','select','button'].includes(el.tag)).length,0);
    assert.equal(card.counts.load,0);
    assert.equal(card.counts.localNotes,0);
});
test('Arrow keys, Home and End visit all four tabs and wrap correctly', () => {
    const card = buildCard(newDocument(), 3);
    card.cardTabs[0].focus();
    for (const [key,index] of [['ArrowRight',1],['ArrowRight',2],['ArrowRight',3],['ArrowRight',0],['ArrowLeft',3],['Home',0],['End',3],['ArrowUp',2],['ArrowDown',3]]) {
        const event=card.tabList.fire('keydown',{key});
        checkActive(card,index);
        assert.equal(card.document.activeElement,card.cardTabs[index]);
        assert.equal(event.prevented,true);
    }
});
test('Switching Custom Info preserves profile DOM and shared footer, and Notes alone invokes its load callback', () => {
    const card=buildCard(newDocument(),4,{loadNotes:()=>{}});
    card.profileFields.draft='unsaved profile text';
    for(const index of [2,3,0]) card.cardTabs[index].fire('click');
    assert.equal(card.profileFields.draft,'unsaved profile text');
    assert.equal(card.tabContent.children[4],card.profileFooter);
    assert.equal(card.counts.load,0);
    card.cardTabs[1].fire('click');
    assert.equal(card.counts.load,1);
    card.cardTabs[2].fire('click');
    assert.equal(card.counts.load,1);
    checkActive(card,2);
});
test('Member card instances have unique tab and panel IDs and independent selection', () => {
    const document=newDocument();
    const first=buildCard(document,5), second=buildCard(document,6,{allowProfileEditing:false});
    first.cardTabs[2].fire('click');
    checkActive(first,2);checkActive(second,0);
    second.cardTabs[2].fire('click');
    checkActive(first,2);checkActive(second,2);
    const ids=[...first.cardTabs,...second.cardTabs,...first.tabContent.children.slice(0,4),...second.tabContent.children.slice(0,4)].map(el=>el.id);
    assert.equal(new Set(ids).size,ids.length);
});
test('Member-only tabs can wrap on narrow cards; custom info table uses theme colors and single-line values', () => {
    assert.match(css,/\.member-profile-panel > \.member-card-tabs\s*\{[^}]*flex-wrap:\s*wrap/);
    assert.match(css,/\.member-profile-panel > \.member-card-tabs > \.member-card-tab\s*\{[^}]*white-space:\s*nowrap/);
    assert.match(css,/\.member-custom-info-table\s*\{[^}]*table-layout:\s*fixed;[^}]*color:\s*var\(--pb-text-strong\)/);
    assert.match(css,/\.member-custom-info-table td\s*\{[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap/);
});
test('Complete member card JavaScript and CSS match the API-served files exactly', () => {
    for (const file of ['js/member-card.js','css/members.css']) {
        assert.equal(read('app/src/'+file),read('api/PluralBridge.Api/PluralBridge.Api/wwwroot/app/'+file));
    }
});

const vm = require('node:vm');
const fieldId = '11111111-1111-4111-8111-111111111111';
const field2Id = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const anchorId = '44444444-4444-4444-8444-444444444444';
const anchor = {objectType:'system',objectId:anchorId,anchorName:'Test house',branch:'system:'+anchorId};
const record = {customFieldId:fieldId,fieldName:'Role',description:'Protector',rank:1};
const next = {customFieldId:field2Id,fieldName:'Likes',description:'Tea',rank:2};
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness(config={}) {
    const document = newDocument();
    const calls = [], events = [];
    let editable = config.editable !== false, busy = false, confirm = true;
    const window = {confirm:()=>confirm};
    const build = new Function('document','window',section('function createMemberCustomInfoView(options) {','/** Shared GUI for the Member Settings tab')+'\nreturn createMemberCustomInfoView;')(document,window);
    const view = build({
        load:async signal=>{calls.push(['read',signal]);return config.load?config.load(signal):[record];},
        save:async (draft,signal)=>{calls.push(['save',clone(draft),signal]);return config.save?config.save(draft):{...draft,customFieldId:draft.customFieldId||field2Id,rank:draft.customFieldId?1:2};},
        remove:async (field,signal)=>{calls.push(['delete',field.customFieldId,signal]);return config.remove?config.remove(field):true;},
        editable:()=>editable, busy:()=>busy, canStart:()=>!busy, canDelete:()=>!busy,
        isActive:()=>true, setBusy:v=>{busy=v;events.push('busy:'+v);},
        onChange:()=>events.push('change'),onCommitted:()=>events.push('commit')
    });
    const all=()=>view.element.all();
    const el=name=>all().find(item=>item.className.split(/\s+/).includes(name));
    const inputs=()=>all().filter(item=>item.tag==='input');
    const rows=()=>el('member-custom-info-table').children[1].children.map(r=>r.children.slice(0,2).map(c=>c.textContent));
    return {view,calls,events,el,inputs,rows,editable:v=>{editable=v;view.refresh();},confirm:v=>{confirm=v;},click:n=>el(n).fire('click')};
}
test('Live Custom Info loads lazily, coalesces simultaneous reads, and preserves server order',async()=>{
    let finish; const h=harness({load:()=>new Promise(resolve=>finish=resolve)});
    assert.equal(h.calls.length,0);
    const p=h.view.load(), q=h.view.load(true);
    assert.equal(p,q);await tick();assert.equal(h.calls.length,1);
    finish([next,record]);await p;
    assert.deepEqual(h.rows(),[['Likes','Tea'],['Role','Protector']]);
});
test('Adding single-line custom info marks a draft and commits the confirmed response only',async()=>{
    const h=harness();await h.view.load();
    h.click('member-custom-info-add');assert.equal(h.view.isDirty(),true);
    h.inputs()[0].value=' Likes ';h.inputs()[1].value='Tea';
    assert.equal(h.calls.length,1);assert.equal(h.view.validate(true),true);
    assert.equal((await h.view.save()).saved,true);
    assert.deepEqual(h.calls[1].slice(0,2),['save',{customFieldId:null,fieldName:'Likes',description:'Tea'}]);
    assert.deepEqual(h.rows(),[['Role','Protector'],['Likes','Tea']]);
    assert.equal(h.view.isDirty(),false);assert.deepEqual(h.events,['change','change','commit']);
});
test('Editing keeps the exact field identity and can clear the value',async()=>{
    const h=harness();await h.view.load();h.click('member-custom-info-edit');
    assert.deepEqual(h.inputs().map(c=>c.value),['Role','Protector']);
    h.inputs()[1].value='';assert.equal((await h.view.save()).saved,true);
    assert.deepEqual(h.calls[1][1],{customFieldId:fieldId,fieldName:'Role',description:null});
    assert.deepEqual(h.rows(),[['Role','']]);
});
test('Cancel restores the accepted list without any mutation',async()=>{
    const h=harness();await h.view.load();h.click('member-custom-info-edit');h.inputs()[1].value='Draft';
    h.view.cancel();assert.equal(h.view.isDirty(),false);assert.equal(h.calls.length,1);
    assert.deepEqual(h.rows(),[['Role','Protector']]);
});
test('Invalid single-line name or value never reaches save callback',async()=>{
    const h=harness();await h.view.load();h.click('member-custom-info-add');
    for(const [name,value] of [['','x'],['x'.repeat(511),'x'],['a\nb','x'],['a\tb','x'],['Name','a\rb'],['Name','a\u2028b']]){
        h.inputs()[0].value=name;h.inputs()[1].value=value;
        assert.equal((await h.view.save()).saved,false);
    }
    assert.equal(h.calls.length,1);assert.equal(h.view.isDirty(),true);
});
test('Rejected save retains both original record and editable draft for retry',async()=>{
    let denied=true;const h=harness({save:d=>{if(denied)throw Error('Denied');return {...d,rank:1}}});
    await h.view.load();h.click('member-custom-info-edit');h.inputs()[1].value='Draft';
    assert.equal((await h.view.save()).saved,false);assert.equal(h.view.isDirty(),true);
    assert.deepEqual(h.rows(),[['Role','Protector']]);assert.equal(h.inputs()[1].value,'Draft');
    denied=false;assert.equal((await h.view.save()).saved,true);assert.deepEqual(h.rows(),[['Role','Draft']]);
});
test('Unknown save outcome keeps draft and blocks duplicate retry until cancel and reload',async()=>{
    const h=harness({save:()=>{const e=Error('Not confirmed');e.uncertain=true;throw e}});
    await h.view.load();h.click('member-custom-info-add');h.inputs()[0].value='New';
    assert.equal((await h.view.save()).saved,false);assert.equal((await h.view.save()).saved,false);
    assert.equal(h.calls.filter(c=>c[0]==='save').length,1);assert.equal(h.view.isDirty(),true);
    h.view.cancel();await tick();assert.equal(h.calls.filter(c=>c[0]==='read').length,2);
});
test('Remove requires confirmation and preserves row until the server confirms',async()=>{
    let finish;const h=harness({remove:()=>new Promise(resolve=>finish=resolve)});await h.view.load();
    h.confirm(false);h.click('member-custom-info-remove');assert.equal(h.calls.length,1);
    h.confirm(true);h.click('member-custom-info-remove');assert.equal(h.calls[1][1],fieldId);
    assert.deepEqual(h.rows(),[['Role','Protector']]);finish(true);await tick();
    assert.match(h.rows()[0][0],/No custom information/);assert.deepEqual(h.events,['busy:true','commit','busy:false']);
});
test('Rejected removal leaves the confirmed field intact',async()=>{
    const h=harness({remove:()=>{throw Error('Denied')}});await h.view.load();h.click('member-custom-info-remove');await tick();
    assert.deepEqual(h.rows(),[['Role','Protector']]);assert.match(h.el('member-custom-info-status').textContent,/Denied/);
});
test('Archived or read-only member keeps fields readable and hides all mutation actions',async()=>{
    const h=harness({editable:false});await h.view.load();
    assert.deepEqual(h.rows(),[['Role','Protector']]);
    for(const action of ['add','edit','remove']) assert.equal(h.el('member-custom-info-'+action).hidden,true);
    h.editable(true);assert.equal(h.el('member-custom-info-add').hidden,false);
});
test('Failed read clears stale data, locks edits, and retry retrieves current values',async()=>{
    let fail=false;const h=harness({load:()=>{if(fail)throw Error('Read denied');return [record]}});
    await h.view.load();fail=true;await h.view.load(true);
    assert.match(h.rows()[0][0],/unavailable/);assert.equal(h.el('member-custom-info-add').disabled,true);
    assert.equal(h.el('member-custom-info-retry').hidden,false);fail=false;
    h.click('member-custom-info-retry');await tick();assert.deepEqual(h.rows(),[['Role','Protector']]);
});
test('Detached card aborts its request and ignores late results',async()=>{
    let finish;const h=harness({load:()=>new Promise(resolve=>finish=resolve)});
    const pending=h.view.load();await tick();h.view.destroy();assert.equal(h.calls[0][1].aborted,true);
    finish([record]);await pending;assert.deepEqual(h.rows(),[]);
});
test('One card never shares data with another card; invalidation reloads independently',async()=>{
    const a=harness(),b=harness({load:()=>[next]});await a.view.load();await b.view.load();
    assert.deepEqual(a.rows(),[['Role','Protector']]);assert.deepEqual(b.rows(),[['Likes','Tea']]);
    a.view.invalidate();await tick();assert.equal(a.calls.length,2);assert.equal(b.calls.length,1);
});

function transport(replies) {
    const calls=[];const window={PluralBridge:{}};
    vm.runInNewContext(read('app/src/js/api-client.js'),{window,URLSearchParams,fetch:async(url,options)=>{
        calls.push({url,options});const r=replies.shift();if(r instanceof Error)throw r;
        return {status:r.status,ok:r.status>=200&&r.status<300,json:async()=>{if(r.invalid)throw Error('invalid JSON');return r.payload}};
    }});
    return {calls,client:window.PluralBridge.apiClient};
}
test('API GET uses exact member and anchor branch, no account in request, and returns ordered list',async()=>{
    const t=transport([{status:200,payload:{customFields:[record,next]}}]);
    assert.deepEqual(clone(await t.client.readMemberCustomFields(memberId,anchor)),[record,next]);
    const url=new URL(t.calls[0].url,'https://pb.test');
    assert.equal(url.pathname,'/api/me/members/'+memberId+'/custom-fields');
    assert.deepEqual(Object.fromEntries(url.searchParams),{anchorObjectType:'system',anchorObjectId:anchorId,anchorName:'Test house',branch:anchor.branch});
    assert.equal(t.calls[0].options.credentials,'same-origin');assert.equal(t.calls[0].options.method,'GET');
});
test('API POST and PUT send only expected fields and exact identity; DELETE requires 204',async()=>{
    const t=transport([{status:201,payload:{customField:next}},{status:200,payload:{customField:record}},{status:204}]);
    await t.client.saveMemberCustomField(memberId,anchor,{customFieldId:null,fieldName:'Likes',description:'Tea'});
    await t.client.saveMemberCustomField(memberId,anchor,record);
    assert.equal(await t.client.deleteMemberCustomField(memberId,anchor,record),true);
    assert.deepEqual(t.calls.map(c=>c.options.method),['POST','PUT','DELETE']);
    assert.equal(t.calls[1].url,'/api/me/members/'+memberId+'/custom-fields/'+fieldId);
    assert.equal(t.calls[2].url,t.calls[1].url);
    const context={anchorObjectType:'system',anchorObjectId:anchorId,anchorName:'Test house',branch:anchor.branch};
    assert.deepEqual(JSON.parse(t.calls[0].options.body),{...context,fieldName:'Likes',description:'Tea'});
    assert.deepEqual(JSON.parse(t.calls[2].options.body),context);
});
test('API rejects missing scope and missing delete ID before fetch',async()=>{
    const t=transport([]);
    await assert.rejects(t.client.readMemberCustomFields(memberId,{...anchor,branch:''}),/selected anchor/);
    await assert.rejects(t.client.deleteMemberCustomField(memberId,anchor,{}),/saved custom field ID/);
    assert.equal(t.calls.length,0);
});
test('API denies incorrect update identity, missing confirmation and ambiguous transport failure',async()=>{
    const t=transport([{status:200,payload:{customField:next}},{status:200,payload:{}},new Error('network')]);
    await assert.rejects(t.client.saveMemberCustomField(memberId,anchor,record),e=>e.uncertain===true);
    await assert.rejects(t.client.deleteMemberCustomField(memberId,anchor,record),e=>e.uncertain===true);
    await assert.rejects(t.client.saveMemberCustomField(memberId,anchor,{fieldName:'X',description:null}),e=>e.uncertain===true);
});
test('API returns readable authorization errors and rejects malformed duplicate list',async()=>{
    const t=transport([{status:403,payload:{error:'Access denied'}},{status:200,payload:{customFields:[record,record]}}]);
    await assert.rejects(t.client.readMemberCustomFields(memberId,anchor),e=>e.status===403&&e.message==='Access denied');
    await assert.rejects(t.client.readMemberCustomFields(memberId,anchor),/duplicate/);
});
test('Navigator captures exact scope and rejects account changes and disabled writes before transport',async()=>{
    const nav=read('app/src/js/navigator.js');
    const start=nav.indexOf('    async function memberCustomInfoRequest('),end=nav.indexOf('    /** Deletes one member',start);
    assert.ok(start>=0&&end>start);
    const calls=[];let account='account';const window={PluralBridge:{developerTools:{databaseWritesDisabled:false},apiClient:{
        readMemberCustomFields:(...a)=>{calls.push(['read',...a]);return []},
        saveMemberCustomField:(...a)=>{calls.push(['save',...a]);return record},
        deleteMemberCustomField:(...a)=>{calls.push(['delete',...a]);return true}
    }}};
    const fn=new Function('window','getAccountId','isSelectable',nav.slice(start,end)+'\nreturn memberCustomInfoRequest;')(window,()=>account,()=>true);
    await fn('read','account',memberId,anchor,anchor.branch,null);
    await fn('save','account',memberId,anchor,anchor.branch,record);
    await fn('delete','account',memberId,anchor,anchor.branch,record);
    assert.deepEqual(calls.map(c=>c[0]),['read','save','delete']);assert.deepEqual(calls[1][2],anchor);
    window.PluralBridge.developerTools.databaseWritesDisabled=true;
    await assert.rejects(fn('delete','account',memberId,anchor,anchor.branch,record),/disabled/);
    account='other';await assert.rejects(fn('read','account',memberId,anchor,anchor.branch,null),/account changed/);
    assert.equal(calls.length,3);
    assert.match(nav,/loadCustomFields:[\s\S]*memberCustomInfoRequest\("read", renderedAccountId, id, row, deleteBranch/);
});
test('Shared card Save routes only Custom Info when its control is marked, and retains failed drafts',async()=>{
    const customInfoControl={},notesControl={},calls=[];
    let valid=true,accepted=false;
    const view={isDirty:()=>true,validate:()=>valid,validationMessage:()=>'Invalid draft',save:async()=>{calls.push('custom');return {saved:accepted}}};
    const fn=new Function('customInfoView','customInfoControl','notesControl','calls',
        ['const memberEditingAllowed=()=>true,closeActiveEditor=()=>{},isSaving=false,notesView=null,customInfoTab="custom";',
        'const selectCardTab=tab=>calls.push(tab),markedControls=()=>[customInfoControl],saveProfileChanges=()=>{throw Error("Profile write");};',
        'const setProfileBusy=v=>calls.push(v),renderChangeState=()=>{};',
        section('    async function performCardSave() {','    /**\n     * Saves the marked profile controls.'),
        'return performCardSave;'].join('\n'))(view,customInfoControl,notesControl,calls);
    valid=false;assert.equal((await fn()).saved,false);assert.deepEqual(calls,['custom']);calls.length=0;
    valid=true;assert.equal((await fn()).saved,false);assert.deepEqual(calls,[true,'custom','custom',false]);calls.length=0;
    accepted=true;assert.equal((await fn()).saved,true);assert.deepEqual(calls,[true,'custom',false]);
});
