const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function setup() {
    const account='account', parent={objectType:'place',objectId:'p',pathKey:'parent',parentPathKey:null};
    const row={objectType:'group',objectId:'g',pathKey:'child',parentPathKey:'parent'};
    let selectedPathKey=row.pathKey,currentAccount=account,resolve,reject;
    const snapshot=()=>({rows:[parent,row],accountId:currentAccount,selectedPathKey});
    const calls=[],opened=[],alerts=[];
    const window={alert:m=>alerts.push(m),PluralBridge:{
        navigator:{getAccountId:()=>currentAccount,getMapSnapshot:snapshot,selectedBranch:()=> 'group:g,place:p'},
        addObjectDialog:{present:(...args)=>opened.push(args)}
    }};
    const context=vm.createContext({window,AbortController,console,fetch:(url,options)=>{
        calls.push({url,options,body:JSON.parse(options.body)});
        return new Promise((r,j)=>{resolve=r;reject=j;});
    }});
    for(const file of ['api-client.js','members.js'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js',file),'utf8'),context);
    const opener={disabled:false,isConnected:true,setAttribute(){},removeAttribute(){}};
    const profile={anchorType:'group',anchorId:'g',parentType:'place',parentId:'p',
        displayName:'Loaded name',description:'Loaded text',hasStoredPolicy:true,visibilityMode:'inherit',permissionMode:'inherit'};
    return {window,opener,calls,opened,alerts,profile,select:v=>selectedPathKey=v,changeAccount:()=>currentAccount='other',
        open:()=>window.PluralBridge.members.openAnchorEditor({opener,pathKey:'child'}),
        finish:(value=profile)=>resolve({ok:true,status:200,text:async()=>JSON.stringify(value)}),
        fail:()=>reject(new Error('Network failed'))};
}
test('Edit waits for the read response then presents the shared dialog once',async()=>{
    const t=setup(), pending=t.open();
    assert.equal(t.opened.length,0);
    assert.equal(t.opener.disabled,true);
    await t.open();
    assert.equal(t.calls.length,1);
    assert.equal(t.calls[0].url,'/api/me/anchors/edit/read');
    assert.deepEqual(t.calls[0].body,{accountId:'account',anchorType:'group',anchorId:'g',branch:'group:g,place:p'});
    t.finish(); await pending;
    assert.equal(t.opened.length,1);
    assert.equal(t.opened[0][2],'group');
    assert.equal(t.opened[0][3].profile.displayName,'Loaded name');
    assert.equal(t.opened[0][3].parent.pathKey,'parent');
    assert.equal(t.opener.disabled,false);
});
test('Selection or account switch suppresses obsolete response',async()=>{
    for(const change of [t=>t.select('parent'),t=>t.changeAccount(),t=>t.opener.isConnected=false]){
        const t=setup(),pending=t.open(); change(t);t.finish();await pending;
        assert.equal(t.opened.length,0);assert.equal(t.alerts.length,0);
    }
});
test('Failed or mismatched response never opens a partial dialog',async()=>{
    for(const fail of [t=>t.fail(),t=>t.finish({...t.profile,parentId:'other'})]){
        const t=setup(),pending=t.open();fail(t);await pending;
        assert.equal(t.opened.length,0);assert.equal(t.alerts.length,1);assert.equal(t.opener.disabled,false);
    }
});
