const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.attrs = {};
        this.listeners = {};
        this.className = '';
        this.textContent = '';
        this.style = {setProperty() {}};
        this.classList = {
            add: name => { this.className += ' ' + name; },
            contains: name => this.className.split(/\s+/).includes(name)
        };
    }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key,value) { this.attrs[key] = String(value); }
    addEventListener(key,fn) { this.listeners[key] = fn; }
    findAll(cls) { return this.children.flatMap(child => [
        ...(child.classList.contains(cls) ? [child] : []), ...child.findAll(cls)
    ]); }
}
const row = (pathKey, objectType, parentPathKey=null, extra={}) => ({
    pathKey, parentPathKey, objectType, objectId:pathKey, anchorName:pathKey,
    nodeLabel:objectType + ': ' + pathKey, ...extra
});

function setup() {
    const tree = new Element('div');
    const place = row('Central Hub', 'place', null, {nodeLabel:'Place: Central Hub (evolving, archived, friend->A, associated<-C)'});
    const member = row('Elizabeth', 'member', place.pathKey);
    const group = row('Primaries', 'group', place.pathKey);
    const system = row('The Harbor', 'system');
    const duplicate = row('Primaries elsewhere', 'group', system.pathKey, {objectId:group.objectId});
    const header = row('Header', 'place', null, {header:true});
    const rows = [place,member,group,system,duplicate,header];
    const opens=[];
    const window = {requestAnimationFrame(){}, PluralBridge:{developerTools:{workspaceTreeEnabled:false},
        members:{openAnchorEditor:options=>opens.push(options)}}};
    const document = {createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};
    let source = fs.readFileSync(path.join(__dirname,'../src/js/navigator.js'),'utf8');
    // Expose only the real tree renderer and selection transition inside this test VM.
    // Suppress unrelated profile I/O; production exports remain untouched.
    const marker = '        mount: mount,';
    assert.ok(source.includes(marker));
    source = source.replace(marker,
        '        testRender: function(t, r, expanded, selected) { tree=t; rows=r; expandedPathKeys=expanded; selectedPathKey=selected; renderTree(); },\n' +
        '        testSelect: function(row) { loadAnchorProfiles=function(){}; loadWorkspaceMemberDetails=function(){}; selectAnchor(row); },\n' + marker);
    vm.runInContext(source,vm.createContext({window,document,Element,console}));
    const navigator=window.PluralBridge.navigator;
    const render=(selected,expanded={[place.pathKey]:true,[system.pathKey]:true})=>navigator.testRender(tree,rows,expanded,selected);
    const links=()=>tree.findAll('navigator-anchor-edit-link');
    return {tree,place,group,system,duplicate,header,member,render,links,navigator,opens};
}
test('selected anchor has one Edit button after its label and before its children',()=>{
    const t=setup();
    t.render(t.place.pathKey);
    assert.equal(t.links().length,1);
    const parent=t.tree.children[0];
    assert.equal(parent.children[1].classList.contains('is-active'),true);
    assert.equal(parent.children[2],t.links()[0]);
    assert.equal(t.links()[0].textContent,'Edit');
    assert.equal(t.links()[0].type,'button');
    assert.equal(t.links()[0].attrs['aria-label'],'Edit Central Hub');
    t.links()[0].listeners.click();
    assert.equal(t.opens[0].pathKey,t.place.pathKey);
    assert.equal(t.opens[0].opener,t.links()[0]);
    assert.equal(t.tree.children[1].findAll('member-tree-node-text')[0].textContent,'member: Elizabeth');
});
test('selection moves Edit to the selected occurrence including nested anchors',()=>{
    const t=setup();
    t.render(t.place.pathKey);
    for (const next of [t.group,t.system,t.duplicate,t.place]) {
        t.navigator.testSelect(next);
        assert.equal(t.links().length,1);
        assert.equal(t.links()[0].attrs['aria-label'],'Edit '+next.anchorName);
    }
});
test('collapsed selected anchor retains Edit; hidden descendants have no Edit',()=>{
    const t=setup();
    t.render(t.place.pathKey,{});
    assert.equal(t.links().length,1);
    t.render(t.group.pathKey,{});
    assert.equal(t.links().length,0);
});
test('members, headers, and missing selections never show Edit',()=>{
    const t=setup();
    for(const selected of [null,t.member.pathKey,t.header.pathKey,'missing']){
        t.render(selected);
        assert.equal(t.links().length,0);
    }
});
