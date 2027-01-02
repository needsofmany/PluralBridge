const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const repo = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(repo, name), 'utf8');
const script = read('app/src/js/navigator-demo.js');
const adapter = read('app/src/js/demo-member-cards.js');

// DOM test adapter for the actual demo module. No HTTP or database are present.
class Node {
    constructor(tag) {
        this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.listeners = {};
        this.className = ''; this.textContent = ''; this.hidden = false;
        this.style = { setProperty: (key, value) => { this.style[key] = value; }, removeProperty: key => { delete this.style[key]; } };
        this.classList = {
            contains: c => this.className.split(' ').includes(c),
            add: c => { if (!this.classList.contains(c)) this.className += ' '+c; },
            remove: c => { this.className = this.className.split(' ').filter(x=>x!==c).join(' '); },
            toggle: (c, force = !this.classList.contains(c)) => { force ? this.classList.add(c) : this.classList.remove(c); return force; }
        };
    }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    appendChild(node) { node.parent = this; this.children.push(node); return node; }
    replaceChildren(...nodes) { for (const child of this.children) child.parent = null; this.children = []; this.append(...nodes); }
    setAttribute(key,value) { this.attrs[key] = String(value); if (key === 'class') this.className = String(value); }
    removeAttribute(key) { delete this.attrs[key]; }
    get isConnected() { return Boolean(this.parent); }
    contains(node) { return node === this || this.children.some(n=>n.contains(node)); }
    closest(selector) { return this.classList.contains(selector.slice(1)) ? this : this.parent?.closest(selector); }
    focus() {}
    replaceWith(node) { const i=this.parent.children.indexOf(this); this.parent.children[i]=node; node.parent=this.parent; this.parent=null; }
    insertBefore(node, sibling) { node.parent=this; this.children.splice(this.children.indexOf(sibling),0,node); }
    showModal() { this.open=true; }
    close() { this.open=false; this.fire("close"); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    addEventListener(key,fn) { this.listeners[key] = fn; }
    querySelectorAll(selector) {
        const matches = n => selector === '[data-demo-object]' ? Boolean(n.dataset.demoObject) : selector.startsWith('.') ? n.className.split(' ').includes(selector.slice(1)) : n.tag === selector;
        return this.children.flatMap(n => [...(matches(n) ? [n] : []), ...n.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter(n => n !== this); this.parent = null; } }
    setPointerCapture(id) { this.pointerCapture = id; }
    getBoundingClientRect() { return {left: 10, width: this.clientWidth}; }
    get clientWidth() {
        if (this.classList.contains('pb-demo-workspace')) return this.fakeWidth ?? 800;
        if (this.className === 'pb-demo-graph') {
            let p=this.parent;
            while (p && !p.classList.contains('pb-demo-workspace')) { if (p.hidden) return 0; p=p.parent; }
            return p ? Math.max(1, Math.floor(p.clientWidth * parseFloat(p.style['--pb-demo-width'] || '38') / 100) - 18) : 0;
        }
        return 800;
    }
    fire(event, data = {}) { return this.listeners[event]?.({preventDefault(){}, ...data}); }
}
function setup() {
    const host = new Node('main'), observers = [], window = new Node('window');
    window.PluralBridge = {dialogTree:{dialogOutlineIcon:()=>new Node('svg')},
        createMemberAccordion(member, options) {
            assert.equal(options.previewHeader, true);
            assert.equal(options.allowProfileEditing, true);
            assert.match(member.memberId, /^demo-navigator-/);
            assert.equal(typeof member.visibilityInherit, "boolean");
            assert.equal(typeof member.permission, "string");
            assert.equal(typeof options.saveProfile, "function");
            assert.equal(typeof options.saveFronting, "function");
            assert.equal(options.loadNotes, undefined);
            assert.equal(options.deleteMember, undefined);
            const card = new Node("details"); card.className = "member-card member-card-preview";
            card.member = member; card.options = options;
            const name = new Node("span"); name.className = "member-name"; name.textContent = member.displayName;
            const avatar = new Node("img"); avatar.className = "member-avatar-image"; avatar.src = member.avatarObjectUrl; avatar.alt = "";
            const toggle = new Node("button"); toggle.className = "member-card-fronting";
            const paint = active => { toggle.textContent = active ? "Fronting" : "Not fronting"; toggle.setAttribute("aria-pressed", active); };
            paint(member.fronting);
            toggle.addEventListener("click", async () => { const result = await options.saveFronting(toggle.getAttribute("aria-pressed") !== "true"); paint(result.fronting); });
            card.append(name, avatar, toggle); return card;
        }
    };
    class ResizeObserver {
        constructor(cb) { this.callback=cb; this.nodes=[]; observers.push(this); }
        observe(node) { this.nodes.push(node); }
        disconnect() { this.disconnected=true; }
    }
    const document = new Node('document');
    document.body = new Node('body'); document.documentElement = new Node('html');
    document.documentElement.dataset.theme = 'light'; document.append(document.documentElement, document.body); document.body.appendChild(host);
    window.setTimeout = fn => { fn(); return 1; };
    window.requestAnimationFrame = fn => { fn(); return 1; };
    window.alert = message => { throw new Error(message); };
    const memberViews = [], revoked = [];
    window.PluralBridge.addMemberView = { async open(options) {
        // Exercise the real Add Member presenter against its standalone view contract.
        memberViews.push(options);
        const dialog = new Node('dialog'); document.body.appendChild(dialog);
        options.onCreated(dialog); dialog.showModal();
        return { dialog };
    }};
    const forbidden = () => { throw Error('Demo must not access live account, API or storage'); };
    Object.defineProperty(window.PluralBridge, 'apiClient', { get: forbidden });
    Object.defineProperty(window.PluralBridge, 'navigator', { get: forbidden });
    Object.defineProperty(window, 'localStorage', { get: forbidden });
    document.createElement = t=>new Node(t); document.createElementNS = (_,t)=>new Node(t);
    let theme = 'light', subscriber;
    window.PluralBridge.theme = {get:()=>theme,toggle:()=>{theme=theme==='light'?'dark':'light'; subscriber?.();},subscribe:fn=>{subscriber=fn;return ()=>{subscriber=null;}}};
    const context = vm.createContext({window, document, AbortController, ResizeObserver,
        URL:{revokeObjectURL:url=>revoked.push(url)}, fetch:forbidden, console});
    for (const file of ['members.js','dialog-tree.js','policy-dropdown.js','add-member-dialog.js','add-object-dialog.js']) {
        vm.runInContext(read('app/src/js/'+file),context);
    }
    vm.runInContext(read('app/src/js/member-toolbar.js'),context);
    vm.runInContext(adapter,context);
    vm.runInContext(script,context);
    const api=window.PluralBridge.navigatorDemo, root=api.render(host);
    return {api,root,host,observers,document,memberViews,revoked,find:c=>root.querySelector('.'+c),all:c=>root.querySelectorAll('.'+c),
        byName:name=>root.querySelectorAll('button').find(n=>n.textContent===name)};
}

test('demo starts in graph mode with the sample cards and every labeled edge; no HTTP',()=>{
    const t=setup();
    assert.equal(t.byName('Graph').getAttribute('aria-pressed'),'true');
    assert.equal(t.find('pb-demo-tree').hidden,true);
    assert.equal(t.find('pb-demo-graph-panel').hidden,false);
    assert.equal(t.find('pb-demo-selection').textContent,'Place: Central Hub');
    assert.deepEqual(t.all('member-name').map(n=>n.textContent),['Elizabeth','Carrie Ann']);
    assert.equal(t.all('pb-demo-graph-node').length,8);
    assert.deepEqual(t.all('pb-demo-graph-node').filter(n=>n.dataset.kind==='member').map(n=>n.textContent),['Elizabeth','Carrie Ann','Heather','Margaret']);
    assert.equal(t.all('pb-demo-tree-relation').length,10);
    assert.ok(t.all('pb-demo-tree-relation').every(n=>['68px','80px'].includes(n.style['--indent'])));
    assert.equal(t.all('pb-demo-edge').length,12);
    assert.deepEqual(t.all('pb-demo-label-relationship').map(n=>n.textContent),['related','sibling','associated','trusts','trusts']);
    assert.equal(t.all('pb-demo-label-structure').filter(n=>n.textContent==='member').length,6);
    assert.equal(t.all('pb-demo-label-structure').filter(n=>n.textContent==='contains').length,1);
    assert.equal(t.root.querySelectorAll('input').length,2);
    assert.ok(t.root.querySelectorAll('input').every(n=>n.type==='checkbox'&&n.checked));
});

test('relationship dropdown independently filters tree rows and directional graph edges without altering selection or layout',()=>{
    const t=setup();
    assert.ok(t.find('member-toolbar-relationships-menu'));
    assert.ok(t.find('pb-demo-mode'));
    const [outgoing,incoming]=t.root.querySelectorAll('input').filter(n=>n.dataset.direction);
    assert.equal(outgoing.parent.querySelector('span').textContent,'My relationships (me -> ?)');
    assert.equal(incoming.parent.querySelector('span').textContent,'Relationships to me (me <- ?)');
    const toggle=(input,checked)=>{input.checked=checked;input.fire('change');};
    const edges=()=>t.all('pb-demo-relationship').filter(n=>n.style.display!=='none').map(n=>[n.dataset.from,n.dataset.to]);
    const labels=()=>t.all('pb-demo-label-relationship').filter(n=>n.style.display!=='none').map(n=>n.textContent);
    const treeRows=()=>t.all('pb-demo-tree-relation').filter(n=>!n.hidden);
    const originalNodes=t.all('pb-demo-graph-node');
    const structuralPaths=t.all('pb-demo-structure');
    assert.equal(edges().length,5);
    assert.equal(treeRows().length,10);
    toggle(incoming,false);
    assert.deepEqual(edges(),[['a','b']]);
    assert.deepEqual(labels(),['related']);
    assert.equal(treeRows().length,5);
    assert.ok(treeRows().every(n=>n.dataset.direction==='outgoing'));
    originalNodes.find(n=>n.dataset.demoObject==='b').fire('click');
    assert.deepEqual(edges(),[['b','c']]);
    assert.deepEqual(labels(),['sibling']);
    assert.deepEqual(t.all('pb-demo-graph-node'),originalNodes);
    toggle(outgoing,false);
    assert.deepEqual(edges(),[]);
    assert.deepEqual(labels(),[]);
    assert.deepEqual(treeRows(),[]);
    assert.equal(structuralPaths.length,7);
    assert.ok(structuralPaths.every(n=>n.style.display!=='none'));
    toggle(incoming,true);
    assert.deepEqual(edges(),[['a','b']]);
    assert.deepEqual(labels(),['related']);
    assert.equal(treeRows().length,5);
    assert.ok(treeRows().every(n=>n.dataset.direction==='incoming'));
    t.byName('Tree').fire('click');
    t.all('pb-demo-twisty').find(n=>n.getAttribute('aria-label')==='Collapse Place: Central Hub').fire('click');
    assert.ok(treeRows().every(n=>n.dataset.direction==='incoming'));
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='c').fire('click');
    t.byName('Graph').fire('click');
    assert.deepEqual(edges(),[['b','c'],['group','c']]);
    assert.deepEqual(labels(),['sibling','trusts']);
    t.find('pb-demo-divider').fire('keydown',{key:'ArrowRight'});
    assert.deepEqual(edges(),[['b','c'],['group','c']]);
    toggle(outgoing,true);
    assert.equal(edges().length,5);
    assert.equal(labels().length,5);
    assert.equal(treeRows().length,8);
    assert.equal(t.find('pb-demo-selection').textContent,'System: Harmony');
});

test('demo anchor types and renamed anchors stay consistent in both views',()=>{
    const t=setup();
    for(const [id,kind,label] of [['a','place','Place: Central Hub'],['b','system','System: The Harbor'],['c','system','System: Harmony'],['group','group','Group: Primaries']]) {
        const graph=t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject===id);
        const tree=t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject===id);
        assert.equal(graph.dataset.kind,kind);
        assert.equal(tree.dataset.kind,kind);
        assert.equal(graph.textContent,label);
        assert.equal(tree.querySelector('span').textContent,label);
        graph.fire('click');
        assert.equal(t.find('pb-demo-selection').textContent,label);
    }
    const labels=t.all('pb-demo-tree-relation').map(n=>n.textContent);
    assert.ok(labels.includes('related → The Harbor'));
    assert.ok(labels.includes('associated → Central Hub'));
    assert.ok(labels.includes('sibling → Harmony'));
});

test('Harmony and Primaries have reciprocal trust statements with independently filtered arrows and tree labels',()=>{
    const t=setup();
    const [outgoing,incoming]=t.root.querySelectorAll('input').filter(n=>n.dataset.direction);
    const toggle=(input,checked)=>{input.checked=checked;input.fire('change');};
    const trustLabels=()=>t.all('pb-demo-label-relationship').filter(n=>n.textContent==='trusts'&&n.style.display!=='none');
    const directions=()=>trustLabels().map(n=>[n.dataset.from,n.dataset.to]);
    assert.deepEqual(directions(),[['c','group'],['group','c']]);
    const treeTrust=t.all('pb-demo-tree-relation').filter(n=>n.textContent.startsWith('trusts'));
    assert.deepEqual(treeTrust.map(n=>n.textContent).sort(),['trusts ← Harmony','trusts ← Primaries','trusts → Harmony','trusts → Primaries'].sort());
    const paths=t.all('pb-demo-relationship').filter(n=>[n.dataset.from,n.dataset.to].includes('group'));
    assert.equal(paths.length,2);
    assert.notEqual(paths[0].getAttribute('d'),paths[1].getAttribute('d'));
    assert.ok(paths.every(n=>n.getAttribute('marker-end')==='url(#pb-demo-arrow)'));
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='c').fire('click');
    toggle(incoming,false);
    assert.deepEqual(directions(),[['c','group']]);
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='group').fire('click');
    assert.deepEqual(directions(),[['group','c']]);
    toggle(outgoing,false);
    toggle(incoming,true);
    assert.deepEqual(directions(),[['c','group']]);
    assert.deepEqual(treeTrust.filter(n=>!n.hidden).map(n=>n.textContent).sort(),['trusts ← Harmony','trusts ← Primaries'].sort());
    toggle(outgoing,true);
    assert.equal(trustLabels().length,2);
    for(const width of [120,320,450,600,900]) {
        const layout=t.api.graphLayout(width), trust=layout.edges.filter(n=>n.type==='trusts');
        assert.equal(trust.length,2);
        assert.ok(trust[0].x<trust[1].x);
        assert.notEqual(trust[0].d,trust[1].d);
        assert.ok(trust.every(n=>n.x>layout.nodes.c[0]+layout.nodeWidth/2 && n.x<layout.nodes.circuit[0]-layout.nodeWidth/2));
    }
});

test('each sample member has the same distinct color on its graph node, tree occurrences and card',()=>{
    const t=setup(), colors=new Set();
    for(const id of ['mommy','yes','circuit','rainbow']) {
        const graph=t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject===id);
        const color=graph.style['--pb-demo-member-color'];
        assert.match(color,/^#[0-9A-F]{6}$/i);
        colors.add(color);
        graph.fire('click');
        assert.equal(t.find('member-card').member.color,color);
        assert.ok(t.all('pb-demo-tree-node').filter(n=>n.dataset.demoObject===id).every(n=>n.style['--pb-demo-member-color']===color));
    }
    assert.equal(colors.size,4);
    assert.ok(t.all('pb-demo-graph-node').filter(n=>n.dataset.kind!=='member').every(n=>n.style['--pb-demo-member-color']===undefined));
    assert.match(read('app/src/css/navigator-demo.css'),/border-left: 6px solid var\(--pb-demo-member-color\)/);
});

test('tree and graph share selection and cards; tree expansion and member aliases survive mode changes',()=>{
    const t=setup();
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='b').fire('click');
    assert.equal(t.find('pb-demo-selection').textContent,'System: The Harbor');
    assert.deepEqual(t.all('member-name').map(n=>n.textContent),['Heather']);
    t.byName('Tree').fire('click');
    assert.equal(t.find('pb-demo-tree').hidden,false);
    assert.equal(t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='b').getAttribute('aria-pressed'),'true');
    t.all('pb-demo-twisty').find(n=>n.getAttribute('aria-label')==='Collapse System: The Harbor').fire('click');
    assert.equal(t.all('pb-demo-tree-node').some(n=>n.dataset.demoObject==='circuit'),false);
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='mommy').fire('click');
    assert.equal(t.all('pb-demo-tree-node').filter(n=>n.dataset.demoObject==='mommy'&&n.getAttribute('aria-pressed')==='true').length,2);
    t.byName('Graph').fire('click');
    assert.equal(t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='mommy').getAttribute('aria-pressed'),'true');
    assert.equal(t.find('pb-demo-selection').textContent,'Member: Elizabeth');
    t.byName('Tree').fire('click');
    assert.equal(t.all('pb-demo-tree-node').some(n=>n.dataset.demoObject==='circuit'),false);
});

test('physical splitter, keyboard adjustments and bounds resize the graph; observer cleans up',()=>{
    const t=setup(), divider=t.find('pb-demo-divider'), workspace=t.find('pb-demo-workspace');
    const oldGraph=t.find('pb-demo-graph').querySelector('svg').getAttribute('viewBox');
    divider.fire('pointerdown',{button:0,pointerId:1});
    assert.equal(divider.pointerCapture,1);
    divider.fire('pointermove',{pointerId:1,clientX:490});
    assert.equal(divider.getAttribute('aria-valuenow'),'60');
    assert.equal(workspace.style['--pb-demo-width'],'60%');
    assert.notEqual(t.find('pb-demo-graph').querySelector('svg').getAttribute('viewBox'),oldGraph);
    divider.fire('pointerup',{pointerId:1});
    divider.fire('pointermove',{pointerId:1,clientX:810});
    assert.equal(divider.getAttribute('aria-valuenow'),'60');
    divider.fire('keydown',{key:'ArrowRight'});
    assert.equal(divider.getAttribute('aria-valuenow'),'62');
    divider.fire('pointerdown',{button:0,pointerId:2});
    divider.fire('pointermove',{pointerId:2,clientX:810});
    assert.equal(divider.getAttribute('aria-valuenow'),divider.getAttribute('aria-valuemax'));
    workspace.fakeWidth=400; t.observers[0].callback();
    assert.equal(Number(divider.getAttribute('aria-valuenow'))<=Number(divider.getAttribute('aria-valuemax')),true);
    t.api.unmount(); assert.equal(t.host.children.length,0); assert.equal(t.observers[0].disconnected,true);
    const newRoot=t.api.render(t.host); assert.notEqual(newRoot,t.root); assert.equal(t.host.children.length,1);
    assert.equal(newRoot.querySelector('.pb-demo-selection').textContent,'Place: Central Hub');
});

test('sample Fronting toggles independently, stays third in the card, and survives navigation and aliases',async()=>{
    const t=setup();
    const toggles=()=>t.all('member-card-fronting');
    assert.deepEqual(toggles().map(n=>n.textContent),['Not fronting','Not fronting']);
    await toggles()[0].fire('click');
    assert.deepEqual(toggles().map(n=>n.getAttribute('aria-pressed')),['true','false']);
    assert.equal(toggles()[0].textContent,'Fronting');
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='b').fire('click');
    assert.equal(toggles()[0].textContent,'Not fronting');
    t.byName('Tree').fire('click');
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='group').fire('click');
    assert.deepEqual(toggles().map(n=>n.getAttribute('aria-pressed')),['true','false']);
    await toggles()[1].fire('click');
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='a').fire('click');
    assert.deepEqual(toggles().map(n=>n.textContent),['Fronting','Fronting']);
    await toggles()[0].fire('click');
    assert.deepEqual(toggles().map(n=>n.textContent),['Not fronting','Fronting']);
    t.api.unmount(); const reopened=t.api.render(t.host);
    assert.ok(reopened.querySelectorAll('.member-card-fronting').every(n=>n.getAttribute('aria-pressed')==='false'));
});

test('the four demo cards use their matching embedded avatars without image requests',()=>{
    const t=setup();
    const images = new Map();
    for(const [id,name,sha] of [
        ['mommy','Elizabeth','e75e98b9f80931a61b04fd459b26ffb35949aba31a98d0908db8ef64b25d8943'],
        ['yes','Carrie Ann','0de24dcc1b96476dfd29aa953d39ce4a9551e88ab91ea1c747a2c5eb5c582d1b'],
        ['circuit','Heather','982d8d028875d91c12892c69fe4d1d4057d8e9e810adf80570f5555e0178ca9e'],
        ['rainbow','Margaret','a51da33532e37e8d2481e3d589e329536d85a4ca696df4e182eac39302e24ec0']
    ]) {
        t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject===id).fire('click');
        const member=t.find('member-card'), avatar=member.querySelector('img');
        assert.equal(member.querySelector('span').textContent,name);
        assert.match(avatar.src,/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/);
        const bytes=Buffer.from(avatar.src.split(',')[1],'base64');
        assert.equal(bytes.toString('ascii',0,4),'RIFF');
        assert.equal(bytes.toString('ascii',8,12),'WEBP');
        assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),sha);
        assert.equal(avatar.alt,'');
        images.set(id,avatar.src);
    }
    t.byName('Tree').fire('click');
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='group').fire('click');
    assert.deepEqual(t.all('member-avatar-image').map(n=>n.src),[images.get('mommy'),images.get('yes')]);
});

test('splitter focus does not outline the full divider and only marks its small grip',()=>{
    const css=read('app/src/css/navigator-demo.css');
    assert.match(css,/\.pb-demo-divider:hover,\s*\.pb-navigator-demo \.pb-demo-divider:active\s*\{[^}]*outline:\s*none;/);
    assert.match(css,/\.pb-demo-divider:hover:focus-visible\s*\{\s*outline:\s*none;\s*box-shadow:\s*none;/);
    assert.match(css,/\.pb-demo-divider:focus-visible \.pb-demo-grip\s*\{\s*background:\s*var\(--pb-focus\)/);
});

test('all graph labels retain valid orientation and the sample relationships across widths',()=>{
    const t=setup();
    for (const width of [120,180,300,600,900]) {
        const layout=t.api.graphLayout(width);
        assert.equal(layout.edges.length,12);
        assert.equal(layout.width,Math.max(320,width));
        for (const [x,y] of Object.values(layout.nodes)) {
            assert.ok(x-layout.nodeWidth/2>=0 && x+layout.nodeWidth/2<=layout.width);
            assert.ok(y>=21 && y<=layout.height-21);
        }
        for (const edge of layout.edges) {
            assert.equal(Number.isFinite(edge.x)&&Number.isFinite(edge.y)&&Number.isFinite(edge.angle),true);
            assert.ok(edge.angle>=-90&&edge.angle<=90);
            assert.ok(edge.x>=0&&edge.x<=layout.width);
            assert.ok(edge.y>=0&&edge.y<=layout.height);
            assert.doesNotMatch(edge.d,/NaN|Infinity/);
        }
    }
});

test('Developer route opens demo locally and bypasses API',async()=>{
    const legacy = read('app/src/js/legacy-app.js');
    const route = legacy.slice(legacy.indexOf('async function renderContract(key)'),legacy.indexOf('function renderFrozenSessionAction(action)'));
    let rendered=0,cleared=0,released=0,status=0;
    const context=vm.createContext({endpointBuilders:{},contractRenderGeneration:0,setContractButtonState(){},setSessionButtonState(){},releaseCurrentMembersView(){released++;},clearOutput(){cleared++;},output:{},window:{PluralBridge:{navigatorDemo:{render(){rendered++;}}}},updateSessionStatus(){status++;},renderPayload(){throw Error('Unexpected payload');},fetchJson(){throw Error('No API in demo');}});
    vm.runInContext(route,context);
    await context.renderContract('navigatorDemo');
    assert.equal(rendered,1);assert.equal(cleared,1);assert.equal(released,1);assert.equal(status,1);
    for(const fn of ['clearOutput','releaseCurrentMembersView','discardMembersSurfaces']) assert.match(legacy,new RegExp(`function ${fn}\\(\\) \\{\\s*window\\.PluralBridge\\.navigatorDemo\\?\\.unmount\\(\\)`));
});

test('Developer entry, loader, authenticated static allowlists and served mirrors are synchronized',()=>{
    const html=read('app/src/index.html'), shell=read('app/src/js/shell.js'), loader=read('app/src/js/app.js');
    assert.match(html,/id="nav-demo-heading"[\s\S]*?data-contract="navigatorDemo"/);
    assert.match(html,/href="\.\/css\/navigator-demo\.css"/);
    assert.match(shell,/const developerContracts = new Set\(\[[\s\S]*?"navigatorDemo"[\s\S]*?\]\)/);
    assert.ok(loader.indexOf('"js/navigator-demo.js"')<loader.indexOf('"js/legacy-app.js"'));
    assert.ok(loader.includes('"js/navigator-demo.js"'));
    const program=read('api/PluralBridge.Api/PluralBridge.Api/Program.cs');
    assert.match(program,/allowedBrowserJsFiles[\s\S]*?"navigator-demo\.js"[\s\S]*?\};/);
    assert.match(program,/allowedBrowserCssFiles[\s\S]*?"navigator-demo\.css"[\s\S]*?\};/);
    const served='api/PluralBridge.Api/PluralBridge.Api/wwwroot/app/';
    for (const [source,destination] of [['index.html','index.html'],['js/app.js','app.js'],['js/legacy-app.js','js/legacy-app.js'],['js/shell.js','js/shell.js'],['js/navigator-demo.js','js/navigator-demo.js'],['js/member-toolbar.js','js/member-toolbar.js'],['js/demo-member-cards.js','js/demo-member-cards.js'],['js/members.js','js/members.js'],['css/navigator-demo.css','css/navigator-demo.css']]) {
        assert.deepEqual(fs.readFileSync(path.join(repo,'app/src',source)),fs.readFileSync(path.join(repo,served,destination)));
    }
    const css=read('app/src/css/navigator-demo.css');
    assert.match(css,/\.pb-demo-cards > \.member-card/);
    assert.doesNotMatch(css,/\.pb-demo-policies|\.pb-demo-avatar/);
    assert.ok(loader.indexOf('"js/demo-member-cards.js"') < loader.indexOf('"js/navigator-demo.js"'));
    assert.match(program,/"demo-member-cards\.js"/);
});

test('shared card adapter provides synthetic data, local save callbacks and no deletion', async () => {
    const t=setup();
    const cards=t.all('member-card');
    assert.equal(cards.length,2);
    assert.equal(cards[0].open,false);
    assert.equal(cards[1].open,false);
    assert.ok(cards.every(c=>c.member.description && c.member.pronouns));
    const result=await cards[1].options.saveProfile({displayName:"Sample edit"});
    assert.equal(result.saved,true);
    assert.equal(result.persisted,false);
    assert.equal(cards[1].options.deleteMember,undefined);
});

test('all demo cards start collapsed including a single selected member', () => {
    const t=setup();
    assert.ok(t.all('member-card').every(card=>card.open===false));
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='mommy').fire('click');
    assert.equal(t.all('member-card').length,1);
    assert.equal(t.find('member-card').open,false);
});

test('saved color repaints every matching tree and graph node in place and follows selection', async () => {
    const t=setup(), color="#2A88CC";
    const matching=()=>t.root.querySelectorAll('[data-demo-object]').filter(node=>node.dataset.demoObject==='mommy');
    const nodes=matching();
    assert.ok(nodes.length>=3);
    const original=nodes[0].style['--pb-demo-member-color'];
    assert.notEqual(original,color);
    const other=t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='yes');
    const otherColor=other.style['--pb-demo-member-color'];
    const card=t.all('member-card')[0];
    assert.equal((await card.options.saveProfile({displayName:"Preview"})).saved,true);
    assert.equal(nodes[0].style['--pb-demo-member-color'],original);
    assert.equal((await card.options.saveProfile({color:"invalid"})).saved,false);
    assert.equal(nodes[0].style['--pb-demo-member-color'],original);
    assert.equal((await card.options.saveProfile({color})).saved,true);
    assert.deepEqual(matching(),nodes);
    assert.ok(nodes.every(node=>node.style['--pb-demo-member-color']===color));
    assert.equal(other.style['--pb-demo-member-color'],otherColor);
    assert.equal(t.find('member-card'),card);
    t.byName('Tree').fire('click');
    t.all('pb-demo-tree-node').find(n=>n.dataset.demoObject==='group').fire('click');
    assert.equal(t.find('member-card').member.color,color);
    assert.ok(t.all('member-card').every(card=>card.open===false));
    t.api.unmount();
    const reopened=t.api.render(t.host);
    assert.equal(reopened.querySelector('.member-card').member.color,original);
});

test('shared Members toolbar and navigator header manage local panel, expansion, theme and settings', () => {
    const t=setup(), tree=t.find('member-toolbar-tree-toggle'), pin=t.find('member-systems-pin-button'), expand=t.find('member-systems-expand-all');
    assert.equal(t.find('member-page-title').textContent,'Members');
    assert.equal(t.find('member-systems-title').textContent,'Plural map navigator');
    assert.equal(pin.getAttribute('aria-pressed'),'true');
    assert.equal(tree.getAttribute('aria-label'),'Hide Tree');
    assert.equal(expand.getAttribute('aria-label'),'Collapse all');
    expand.fire('click'); assert.equal(expand.getAttribute('aria-label'),'Expand all');
    assert.equal(t.find('pb-demo-tree').querySelectorAll('.pb-demo-tree-node').length,1);
    expand.fire('click'); assert.equal(expand.getAttribute('aria-label'),'Collapse all');
    pin.fire('click'); assert.equal(t.find('pb-demo-nav').hidden,true);
    assert.equal(tree.getAttribute('aria-label'),'Show Tree');
    tree.fire('click'); assert.equal(t.find('pb-demo-nav').hidden,false);
    assert.ok(t.find('pb-demo-workspace').classList.contains('pb-demo-nav-overlay'));
    pin.fire('click'); assert.equal(pin.getAttribute('aria-pressed'),'true');
    assert.equal(t.find('pb-demo-divider').hidden,false);
    tree.fire('click'); assert.equal(t.find('pb-demo-nav').hidden,true);
    const theme=t.find('member-toolbar-theme');
    assert.equal(theme.querySelector('.member-toolbar-label').textContent,'Dark');
    theme.fire('click'); assert.equal(theme.querySelector('.member-toolbar-label').textContent,'Light');
    assert.ok(t.find('member-toolbar-add-menu').querySelectorAll('button').every(n=>!n.disabled));
    assert.ok(t.find('member-toolbar-presentation').disabled);
    t.find('member-toolbar-settings').fire('click');
    const dialog=t.find('member-tree-settings-dialog');
    assert.equal(dialog.open,true);
    const checkbox=dialog.querySelector('input'); checkbox.checked=true; checkbox.fire('change');
    assert.equal(t.find('pb-demo-cards').classList.contains('hide-archived-members'),false);
});

function addOption(t, label) {
    const item=t.find('member-toolbar-add-menu').querySelectorAll('button').find(n=>n.querySelector('span')?.textContent===label);
    assert.ok(item, label); assert.equal(Boolean(item.disabled),false); item.fire('click');
}
function findInput(dialog,id) { return [...dialog.querySelectorAll('input'),...dialog.querySelectorAll('textarea')].find(n=>n.id===id); }
function activeAnchorDialog(t) { return t.document.body.querySelector('.member-add-object-dialog'); }
function selectDestination(dialog,path) {
    const button=dialog.querySelectorAll('button').find(n=>n.getAttribute('data-path-key')===path &&
        n.className.includes('member-system-node-button'));
    assert.ok(button, path); button.fire('click');
}

test('Add Member uses the existing presenter, creates a synthetic profile and graph membership, preserves selected alias', async()=>{
    const t=setup();
    t.byName('Tree').fire('click');
    const aliases=t.all('pb-demo-tree-node').filter(n=>n.dataset.demoObject==='mommy');
    aliases[1].fire('click');
    addOption(t,'Member');
    const view=t.memberViews.at(-1);
    assert.equal(view.value.destinationId,'demo:a/group');
    assert.ok(view.destinations.some(d=>d.type==='member' && d.selectable===false));
    assert.ok(view.destinations.every(d=>d.type!=='account'));
    const draft={name:'New member',pronouns:'they/them',description:'Synthetic description',color:'#123456',
        visibility:'2',permission:'editor',destinationId:'demo:a/group',avatarUrl:'blob:local-test'};
    view.onAvatarCreated(draft.avatarUrl);
    const result=await view.onSubmit(draft);
    assert.equal(result.created,true);
    assert.equal(t.find('pb-demo-selection').textContent,'Member: New member');
    const card=t.find('member-card');
    assert.equal(card.member.displayName,'New member');
    assert.equal(card.member.pronouns,'they/them');
    assert.equal(card.member.description,'Synthetic description');
    assert.equal(card.member.visibilityTypeId,2);
    assert.equal(card.member.visibilityInherit,false);
    assert.equal(card.member.permission,'editor');
    assert.equal(card.member.avatarObjectUrl,'blob:local-test');
    assert.equal(card.member.color,'#123456');
    assert.equal(card.open,false);
    assert.ok(t.all('pb-demo-tree-node').some(n=>n.dataset.demoObject===result.id));
    t.byName('Graph').fire('click');
    assert.ok(t.all('pb-demo-graph-node').some(n=>n.dataset.demoObject===result.id));
    assert.equal(t.all('pb-demo-structure').length,8);
    assert.equal(t.find('pb-demo-graph').style.height,'605px');
    t.all('pb-demo-graph-node').find(n=>n.dataset.demoObject==='group').fire('click');
    assert.ok(t.all('member-name').some(n=>n.textContent==='New member'));
    assert.ok(!t.revoked.includes(draft.avatarUrl));
    t.api.unmount();
    assert.ok(t.revoked.includes(draft.avatarUrl));
    const reopened=t.api.render(t.host);
    assert.equal(reopened.querySelectorAll('.pb-demo-graph-node').length,8);
});

test('actual shared Add System, Group and Place dialogs create root and nested anchors',async()=>{
    const t=setup();
    addOption(t,'System');
    let dialog=activeAnchorDialog(t);
    assert.ok(dialog);
    // Invalid or blank name cannot create an item.
    await dialog.querySelector('form').fire('submit');
    assert.equal(t.all('pb-demo-graph-node').length,8);
    selectDestination(dialog,'account:demo-navigator-account');
    findInput(dialog,'member-add-overlay-name').value='New System';
    findInput(dialog,'member-add-overlay-description').value='Root description';
    findInput(dialog,'member-add-overlay-anchor-color').value='#112233';
    await dialog.querySelector('form').fire('submit');
    assert.equal(activeAnchorDialog(t),null);
    assert.equal(t.find('pb-demo-selection').textContent,'System: New System');
    assert.equal(t.all('pb-demo-graph-node').length,9);
    assert.equal(t.all('pb-demo-structure').length,7);
    const newSystem=t.all('pb-demo-graph-node').find(n=>n.textContent==='System: New System');
    assert.equal(newSystem.style['--pb-demo-anchor-color'],'#112233');
    addOption(t,'Place');
    dialog=activeAnchorDialog(t);
    assert.ok(dialog);
    findInput(dialog,'member-add-overlay-name').value='New Place';
    await dialog.querySelector('form').fire('submit');
    assert.equal(t.find('pb-demo-selection').textContent,'Place: New Place');
    assert.equal(t.all('pb-demo-structure').length,8);
    addOption(t,'Group');
    dialog=activeAnchorDialog(t);
    findInput(dialog,'member-add-overlay-name').value='New Group';
    await dialog.querySelector('form').fire('submit');
    assert.equal(t.find('pb-demo-selection').textContent,'Group: New Group');
    assert.equal(t.all('pb-demo-graph-node').length,11);
    assert.equal(t.all('pb-demo-structure').length,9);
    addOption(t,'Member');
    const view=t.memberViews.at(-1);
    assert.ok(view.value.destinationId.endsWith('/added-2/added-3'));
    const draft={name:'Nested member',color:'#223344',visibility:'inherit',permission:'inherit',destinationId:view.value.destinationId};
    await view.onSubmit(draft);
    assert.equal(t.find('member-card').member.displayName,'Nested member');
    assert.equal(t.all('pb-demo-graph-node').length,12);
    assert.equal(t.all('pb-demo-structure').length,10);
});

test('cancelled or invalid creation leaves both views unchanged and stale submissions cannot write',async()=>{
    const t=setup();
    addOption(t,'Member');
    const view=t.memberViews.at(-1);
    const draft={name:'Test',color:'#112233',visibility:'inherit',permission:'inherit',destinationId:'demo:a/mommy'};
    const invalid=await view.onSubmit(draft);
    assert.match(invalid.status,/Select a system/);
    assert.equal(t.all('pb-demo-graph-node').length,8);
    view.onAvatarCreated('blob:cancelled');
    view.onClose();
    assert.ok(t.revoked.includes('blob:cancelled'));
    await view.onSubmit({...draft,destinationId:'demo:a'});
    assert.equal(t.all('pb-demo-graph-node').length,8);
    addOption(t,'System');
    const dialog=activeAnchorDialog(t);
    assert.ok(dialog);
    dialog.querySelector('.member-add-dialog-cancel').fire('click');
    assert.equal(t.all('pb-demo-graph-node').length,8);
    assert.equal(activeAnchorDialog(t),null);
});

test('Add dialog host contains no production account, API, SQL, or persistent storage dependencies',()=>{
    const source=read('app/src/js/members.js');
    const isolated=source.slice(source.indexOf('function createAddItemSession('),source.indexOf('function presentRelationshipDialog('));
    assert.doesNotMatch(isolated,/apiClient|localStorage|sessionStorage|fetch\(|readMapSnapshot\(\)|currentAccountId\(\)/);
});

test('account is the selectable top tree node and graph scope; peers are created without selecting a destination again', async()=>{
    const t=setup();
    t.byName('Tree').fire('click');
    const tree=t.find('pb-demo-tree');
    const account=tree.querySelectorAll('.pb-demo-tree-node')[0];
    assert.equal(account.dataset.kind,'account');
    assert.equal(account.querySelector('span').textContent,'My account');
    assert.equal(account.parent.style['--indent'],'0px');
    const peerIds=['a','b','c'];
    for(const id of peerIds) {
        const row=tree.querySelectorAll('.pb-demo-tree-node').find(n=>n.dataset.demoObject===id);
        assert.equal(row.parent.style['--indent'],'12px');
    }
    account.fire('click');
    assert.equal(t.find('pb-demo-selection').textContent,'My account');
    assert.equal(t.all('member-card').length,4);
    assert.ok(t.all('member-card').every(c=>c.open===false));
    assert.equal(t.find('pb-demo-graph-account').getAttribute('aria-pressed'),'true');
    addOption(t,'System');
    let dialog=activeAnchorDialog(t);
    const accountDestination=dialog.querySelectorAll('button').find(n=>
        n.getAttribute('data-path-key')==='account:demo-navigator-account' && n.getAttribute('aria-current')==='true');
    assert.ok(accountDestination);
    assert.equal(dialog.querySelectorAll('button').filter(n=>n.getAttribute('data-path-key')==='account:demo-navigator-account').length,1);
    findInput(dialog,'member-add-overlay-name').value='Peer System';
    await dialog.querySelector('form').fire('submit');
    const newPeer=tree.querySelectorAll('.pb-demo-tree-node').find(n=>n.dataset.demoObject==='added-1');
    assert.ok(newPeer);
    assert.equal(newPeer.parent.style['--indent'],'12px');
    assert.equal(t.find('pb-demo-selection').textContent,'System: Peer System');
    // The selected peer anchor is now the default parent for a child.
    addOption(t,'Place');
    dialog=activeAnchorDialog(t);
    assert.ok(dialog.querySelectorAll('button').some(n=>n.getAttribute('data-path-key')==='demo:added-1' &&
        n.getAttribute('aria-current')==='true'));
    findInput(dialog,'member-add-overlay-name').value='Child Place';
    await dialog.querySelector('form').fire('submit');
    assert.equal(tree.querySelectorAll('.pb-demo-tree-node').find(n=>n.dataset.demoObject==='added-2').parent.style['--indent'],'24px');
    t.byName('Graph').fire('click');
    assert.equal(t.all('pb-demo-graph-node').length,10);
    assert.equal(t.all('pb-demo-relationship').length,5);
    assert.equal(t.all('pb-demo-structure').length,8);
    t.find('pb-demo-graph-account').fire('click');
    assert.equal(t.find('pb-demo-selection').textContent,'My account');
    assert.equal(tree.querySelectorAll('.pb-demo-tree-node')[0].getAttribute('aria-pressed'),'true');
    addOption(t,'Member');
    const view=t.memberViews.at(-1);
    assert.equal(view.value.destinationId,null);
    assert.ok(view.destinations.every(row=>row.type!=='account'));
    assert.ok(view.destinations.some(row=>row.id==='demo:added-1'));
    view.onClose();
    addOption(t,'Place');
    dialog=activeAnchorDialog(t);
    assert.ok(dialog.querySelectorAll('button').some(n=>n.getAttribute('data-path-key')==='account:demo-navigator-account' &&
        n.getAttribute('aria-current')==='true'));
    findInput(dialog,'member-add-overlay-name').value='Peer Place';
    await dialog.querySelector('form').fire('submit');
    assert.equal(tree.querySelectorAll('.pb-demo-tree-node').find(n=>n.dataset.demoObject==='added-3').parent.style['--indent'],'12px');
    assert.equal(t.all('pb-demo-structure').length,8);
    assert.equal(t.all('pb-demo-graph-node').length,11);
});

test('demo body delegates scrolling to independent keyboard-accessible navigator and member regions', () => {
    const t=setup(), nav=t.find('pb-demo-nav'), tree=t.find('pb-demo-tree');
    const graphScroll=t.find('pb-demo-graph-scroll'), cards=t.find('pb-demo-cards');
    const workspace=t.find('pb-demo-workspace');
    assert.equal(tree.parent,nav);
    assert.equal(graphScroll.parent,t.find('pb-demo-graph-panel'));
    assert.equal(t.find('pb-demo-graph').parent,graphScroll);
    assert.equal(t.find('pb-demo-graph-account').parent,graphScroll.parent);
    assert.equal(cards.parent,t.find('pb-demo-content'));
    assert.equal(t.find('pb-demo-selection').parent,cards.parent);
    assert.equal(t.find('pb-demo-divider').parent,workspace);
    for(const region of [tree,graphScroll,cards]) {
        assert.equal(region.tabIndex,0);
        assert.equal(region.getAttribute('role'),'region');
        assert.match(region.getAttribute('aria-label'),/^Scrollable/);
    }
    const css=read('app/src/css/navigator-demo.css');
    assert.match(css,/\.pb-demo-body\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/);
    assert.match(css,/\.pb-demo-workspace\s*\{[^}]*grid-template-rows:\s*minmax\(0,1fr\);[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/);
    assert.match(css,/\.pb-demo-tree,\s*\.pb-navigator-demo \.pb-demo-graph-scroll,\s*\.pb-navigator-demo \.pb-demo-cards\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/);
    assert.match(css,/\.pb-demo-content\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*hidden;/);
    assert.match(css,/\.pb-demo-nav-overlay \.pb-demo-nav\s*\{[^}]*top:\s*0;\s*bottom:\s*0;/);
});

test('graph account header has intrinsic row height; only tree-row buttons grow horizontally', () => {
    const css=read('app/src/css/navigator-demo.css');
    const shared=css.match(/\.pb-navigator-demo \.pb-demo-tree-node\s*\{([^}]+)\}/)[1];
    assert.doesNotMatch(shared,/\bflex\s*:/);
    assert.match(css,/\.pb-demo-row > \.pb-demo-tree-node\s*\{\s*flex:\s*1 1 auto;/);
    assert.match(css,/\.pb-demo-graph-account\s*\{[^}]*flex:\s*0 0 auto;/);
    const t=setup();
    assert.equal(t.find('pb-demo-graph-account').parent,t.find('pb-demo-graph-panel'));
    assert.equal(t.find('pb-demo-graph-scroll').parent,t.find('pb-demo-graph-panel'));
});
