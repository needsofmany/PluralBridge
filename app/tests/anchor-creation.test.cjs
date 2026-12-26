const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const account = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const created = '33333333-3333-4333-8333-333333333333';
const types = ['system','group','place'];
function setup() {
    let current = account, status = 201, invalidReceipt = false, fail = false;
    const calls=[], refresh=[], branches=[];
    const navigator = {
        getAccountId:()=>current,
        selectedBranch(destination,rows) {
            branches.push({destination,rows});
            const nodes=[];
            while(destination && rows.includes(destination)) {
                nodes.push(destination.objectType+':'+destination.objectId);
                destination=rows.find(row=>row.pathKey===destination.parentPathKey);
            }
            return nodes.join(',');
        },
        refresh(key) { refresh.push(key); }
    };
    const window = {PluralBridge:{navigator,developerTools:{databaseWritesDisabled:false}}};
    const context=vm.createContext({window,console:{info(){},warn(){}},fetch:async (url,options)=>{
        const body=JSON.parse(options.body);
        calls.push({url,options,body});
        if(fail) throw new Error('Network unavailable');
        return {status,text:async()=>JSON.stringify(status===201?(invalidReceipt?{}:{
            anchorId:created,anchorType:body.anchorType,destinationType:body.destinationType,destinationId:body.destinationId
        }):{error:'Rejected'})};
    }});
    for(const file of ['api-client.js','members.js'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js',file),'utf8'),context);
    return {calls,refresh,branches,window,create:window.PluralBridge.members.createAnchor,
        setStatus:s=>status=s,invalid:()=>invalidReceipt=true,fail:()=>fail=true,change:()=>current='other'};
}
function draft(type) {
    const destination={objectType:type,objectId:type==='account'?account:id,pathKey:'selected'};
    return {accountId:account,destination,rows:[destination],displayName:' New Anchor ',description:' Note ',color:'#c74498',
        visibility:type==='account'?'1':'inherit',permission:type==='account'?'owner':'inherit'};
}
for(const kind of types) for(const parent of ['account',...types]) test(kind+' under '+parent,async()=>{
    const t=setup(), request=draft(parent), root=parent==='account';
    const result=await t.create(kind,request);
    assert.equal(result.created,true);
    assert.equal(result.anchorId,created);
    assert.equal(t.calls.length,1);
    assert.equal(t.calls[0].url,'/api/me/anchors');
    assert.equal(t.calls[0].options.method,'POST');
    assert.equal(t.calls[0].options.credentials,'same-origin');
    assert.deepEqual(t.calls[0].body,{
        anchorType:kind,destinationType:parent,destinationId:root?account:id,
        branch:root?null:parent+':'+id,displayName:'New Anchor',description:'Note',color:'#c74498',
        visibilityMode:root?'explicit':'inherit',visibilityTypeId:root?1:null,
        permissionMode:root?'explicit':'inherit',permissionCode:root?'owner':null
    });
    assert.deepEqual(t.refresh,[root?'':'selected']);
    assert.equal(t.branches.length,root?0:1);
});
test('write switch preserves preview with no network or refresh',async()=>{
    const t=setup();
    t.window.PluralBridge.developerTools.databaseWritesDisabled=true;
    const result=await t.create('place',draft('account'));
    assert.match(result.status,/Preview only/);
    assert.equal(t.calls.length,0);
    assert.equal(t.refresh.length,0);
});
test('explicit policies and captured occurrence reach API',async()=>{
    const t=setup(), request=draft('group');
    request.visibility='2'; request.permission='editor';
    await t.create('place',request);
    assert.equal(t.calls[0].body.visibilityTypeId,2);
    assert.equal(t.calls[0].body.permissionCode,'editor');
    assert.equal(t.branches[0].rows,request.rows);
});
test('nested branch uses the original occurrence and all of its ancestors',async()=>{
    const t=setup(), request=draft('group');
    const parent={objectType:'place',objectId:created,pathKey:'parent'};
    request.rows=[parent,{...request.destination,parentPathKey:'parent'}];
    const result=await t.create('system',request);
    assert.equal(result.created,true);
    assert.equal(t.calls[0].body.branch,'group:'+id+',place:'+created);
});
test('account change, foreign root, and invalid branch prevent any request',async()=>{
    const t=setup(), foreign=draft('account');
    foreign.destination.objectId=id;
    assert.equal((await t.create('place',foreign)).error,true);
    const invalid=draft('group'); invalid.rows=[];
    assert.equal((await t.create('place',invalid)).error,true);
    t.change();
    assert.equal((await t.create('place',draft('system'))).error,true);
    assert.equal(t.calls.length,0);
});
for(const status of [400,401,403,409,500]) test('HTTP '+status+' does not refresh or report success',async()=>{
    const t=setup(); t.setStatus(status);
    const result=await t.create('group',draft('system'));
    assert.equal(result.error,true);
    assert.equal(result.uncertain,status>=409);
    assert.equal(t.refresh.length,0);
});
test('missing receipt and network failure require refresh before retry',async()=>{
    const t=setup(); t.invalid();
    assert.equal((await t.create('place',draft('account'))).uncertain,true);
    t.fail();
    assert.equal((await t.create('place',draft('account'))).uncertain,true);
    assert.equal(t.refresh.length,0);
});
