const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

for (const kind of ['system','group','place']) test(kind+' sends the explicit edit color flag', async()=>{
    const calls=[];
    const account='11111111-1111-4111-8111-111111111111', id='22222222-2222-4222-8222-222222222222';
    const anchor={objectType:kind,objectId:id,pathKey:'anchor'};
    const window={PluralBridge:{navigator:{
        getAccountId:()=>account,selectedBranch:()=>kind+':'+id,refresh:()=>{}
    },developerTools:{databaseWritesDisabled:false},apiClient:{saveAnchorEdit:async body=>{
        calls.push(body); return {anchorType:kind,anchorId:id};
    }}}};
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/js/members.js'),'utf8'),
        vm.createContext({window,console}));
    const draft={accountId:account,anchor,rows:[anchor],displayName:'Name',description:'Note',
        visibility:'inherit',permission:'inherit'};
    const save=window.PluralBridge.members.saveAnchorEdit;
    assert.equal((await save(kind,{...draft,setColor:false,color:null})).saved,true);
    assert.equal(calls[0].setColor,false);
    assert.equal(calls[0].color,null);
    assert.equal((await save(kind,{...draft,setColor:true,color:'#c74498'})).saved,true);
    assert.equal(calls[1].setColor,true);
    assert.equal(calls[1].color,'#c74498');
});
