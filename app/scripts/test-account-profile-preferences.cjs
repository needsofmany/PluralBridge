// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
class Element {
    constructor(tag) {
        this.tagName=tag; this.children=[]; this.dataset={}; this.attributes={}; this.events={};
        this.className=''; this.disabled=false; this.value=''; this._text=''; this.parent=null;
        const classes=()=>this.className.split(/\s+/).filter(Boolean);
        this.classList={add:n=>this.classList.toggle(n,true),toggle:(n,yes)=>{const set=new Set(classes());if(yes===undefined)yes=!set.has(n);if(yes)set.add(n);else set.delete(n);this.className=[...set].join(' ');return yes;},contains:n=>classes().includes(n)};
    }
    append(...items){for(const item of items){this.children.push(item);item.parent=this;}}
    appendChild(item){this.append(item);return item;}
    replaceChildren(...items){this.children.forEach(item=>item.parent=null);this.children=[];this._text='';this.append(...items);}
    set textContent(v){this.replaceChildren();this._text=String(v);}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
    get all(){return this.children.flatMap(c=>[c,...c.all]);}
    get options(){return this.children.filter(c=>c.tagName==='option');}
    get isConnected(){return this===host||!!this.parent?.isConnected;}
    setAttribute(k,v){this.attributes[k]=String(v);}
    addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
    async fire(k){for(const fn of this.events[k]||[])await fn({target:this,preventDefault(){},stopPropagation(){}});}
    focus(){}
    matches(s){return s.startsWith('.')?this.classList.contains(s.slice(1)):this.tagName===s;}
    querySelectorAll(s){const direct=s.startsWith(':scope > ');if(direct)s=s.slice(9);const parts=s.split(',').map(v=>v.trim());return (direct?this.children:this.all).filter(c=>parts.some(t=>c.matches(t)));}
    querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const host=new Element('main');
let account={accountId:'test-account',displayName:'Example 9',email:'example-9@pluralbridge.org',accountStatus:{statusName:'Active',isActive:true},pronouns:'they/them',description:'Original description',hasAvatar:false,isEmailVerified:true,languageCode:'en',appearance:'light',timeZoneId:'America/Los_Angeles',showArchivedMembers:false};
let fail=false,requests=[];
const ctx=vm.createContext({window:{PluralBridge:{shell:{updateAccountProfile(){}},apiClient:{async fetchJson(route,opts){
    assert.equal(route,'/api/me/profile');const body=opts.body?JSON.parse(opts.body):null;requests.push({method:opts.method||'GET',body});
    if(opts.method==='PUT'){if(fail){opts.onResponse({status:400});throw Error('Rejected');}opts.onResponse({status:200});Object.assign(account,body);}
    return {...account};
}}}},document:{createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),getElementById:id=>id==='appOutput'?host:null},
AbortController,MutationObserver:class{observe(){}disconnect(){}},Intl,TextEncoder,URL,
clearOutput:()=>host.replaceChildren(),createAppPage:title=>{const page=new Element('section'),body=new Element('div');page.append(body);return {page,body};}});
vm.runInContext(fs.readFileSync(process.argv[2] || path.join(__dirname,'..','src','js','account-profile.js'),'utf8'),ctx);
const tick=()=>new Promise(r=>setImmediate(r));
async function render(){host.replaceChildren();ctx.window.PluralBridge.accountProfile.render();await tick();}
const c=key=>host.all.find(el=>el.dataset.preference===key);
const b=selector=>host.querySelector(selector);
const save=()=>b('.member-add-dialog-save'),cancel=()=>b('.member-add-dialog-cancel');
const set=async(key,value)=>{c(key).value=value;await c(key).fire('change');};
const puts=()=>requests.filter(r=>r.method==='PUT').map(r=>r.body);
(async()=>{
 await render();
 assert.deepEqual(host.querySelectorAll('.account-profile-group-title').map(e=>e.textContent),['Settings','Profile details','Preferences','Application','Danger Zone']);
 assert.equal(b('.account-profile-verification').textContent,'Verified');
 for(const [key,value] of Object.entries({languageCode:'en',appearance:'light',timeZoneId:'America/Los_Angeles',showArchivedMembers:'false'}))assert.equal(c(key).value,value);
 assert.ok(save().disabled&&cancel().disabled);
 const danger=b('.account-profile-danger-zone'), deleteUser=b('.account-profile-delete-user');
 assert.equal(danger.querySelector('.account-profile-group-title').textContent,'Danger Zone');
 assert.equal(deleteUser.textContent,'Delete user');assert.ok(deleteUser.disabled);assert.equal(deleteUser.type,'button');
 assert.ok(danger.textContent.includes('Delete your profile'));
 assert.ok(danger.textContent.includes('Permanently delete the user example-9@pluralbridge.org.'));
 assert.ok(danger.parent.children.indexOf(danger)<danger.parent.children.indexOf(b('.account-profile-actions')));
 assert.equal((deleteUser.events.click||[]).length,0);const beforeDelete=requests.length;await deleteUser.fire('click');assert.equal(requests.length,beforeDelete);
 console.log('PASS 1: verified badge, all live values, inert Danger Zone and clean initial controls');
 await set('languageCode','es');await set('appearance','dark');await set('timeZoneId','UTC');await set('showArchivedMembers','true');
 assert.ok(!save().disabled&&!cancel().disabled);
 await cancel().fire('click');assert.equal(c('languageCode').value,'en');assert.equal(c('appearance').value,'light');assert.equal(c('timeZoneId').value,'America/Los_Angeles');assert.equal(c('showArchivedMembers').value,'false');assert.deepEqual(puts(),[]);assert.ok(save().disabled);
 console.log('PASS 2: Cancel restores all four fields and sends no PUT');
 await set('languageCode','es');await set('appearance','dark');await set('timeZoneId','UTC');await set('showArchivedMembers','true');await save().fire('click');
 assert.deepEqual(puts(),[{languageCode:'es',appearance:'dark',timeZoneId:'UTC',showArchivedMembers:true}]);assert.ok(save().disabled);
 await render();assert.equal(c('showArchivedMembers').value,'true');assert.equal(c('languageCode').value,'es');assert.equal(c('appearance').value,'dark');assert.equal(c('timeZoneId').value,'UTC');
 console.log('PASS 3: save and reload all preferences');
 await set('showArchivedMembers','false');await save().fire('click');assert.deepEqual(puts().at(-1),{showArchivedMembers:false});assert.equal(account.languageCode,'es');
 console.log('PASS 4: false is boolean, other fields omitted');
 fail=true;await set('appearance','system');await save().fire('click');assert.ok(b('.account-profile-save-status').textContent.includes('HTTP 400'));assert.equal(c('appearance').value,'system');assert.ok(!save().disabled);await cancel().fire('click');assert.equal(c('appearance').value,'dark');
 console.log('PASS 5: failed save preserves draft and Cancel restores stored value');
 fail=false;account.isEmailVerified=false;account.languageCode='en-GB';account.timeZoneId='Europe/London';await render();assert.equal(b('.account-profile-verification').textContent,'Unverified');assert.equal(c('languageCode').value,'en-GB');assert.equal(c('timeZoneId').value,'Europe/London');assert.ok(c('languageCode').options.some(o=>o.value==='en-GB'));
 console.log('PASS 6: unverified badge and existing language fallback');
 const edit=host.all.find(el=>el.attributes['aria-label']==='Change description');await edit.fire('click');const description=host.all.find(el=>el.attributes['aria-label']==='Description');description.value='New description';await description.fire('input');await save().fire('click');assert.deepEqual(puts().at(-1),{description:'New description'});assert.equal(account.languageCode,'en-GB');
 console.log('PASS 7: original profile editing sends only the existing field');
 delete account.languageCode;await render();assert.ok(host.textContent.includes('The profile could not be loaded.'));assert.equal(c('languageCode'),undefined);
 console.log('PASS 8: missing API contract fails safely');
})().catch(e=>{console.error(e);process.exitCode=1});
