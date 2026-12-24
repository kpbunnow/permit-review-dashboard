"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const URL_A = 'https://madison-prod-av.accela.com/portlets/cap/capsummary/CapTabSummary.do?mode=list&module=Enforcement&serviceProviderCode=MADISON&ID1=99XX1&ID2=00000&ID3=00101&clearForm=clearForm';
const URL_B = URL_A.replace('ID3=00101', 'ID3=00102');
function app(extra) {
  return load(Object.assign({location: {search:'?window=app',protocol:'http:',href:'http://localhost/'},
    open(){throw new Error('Private-profile navigation must not be used');}}, extra));
}
test('desktop HTTP and network failures never reopen in the private profile', async () => {
  for (const fetch of [async()=>({ok:false,status:404}),async()=>{throw new TypeError('Synthetic dropped acknowledgement');}]) {
    const D=app({fetch});await D.openAccela(URL_A);
    assert.match(D.accelaSupportLine(),/handoff not confirmed/);
    assert.doesNotMatch(D.accelaSupportLine(),/99XX1|00101|https:/);
  }
  const D=app({fetch:undefined});D.openAccela(URL_A);
  assert.match(D.accelaSupportLine(),/handoff unavailable/);
});
test('overlapping clicks for the same desktop link share a handoff', async () => {
  let finish, calls=0;
  const D=app({fetch:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}});
  const a=D.openAccela(URL_A), b=D.openAccela(URL_A);
  assert.equal(a,b);await new Promise(setImmediate);assert.equal(calls,1);
  finish({ok:true,status:200});await a;
  assert.match(D.accelaSupportLine(),/handoff accepted/);
});
test('an old failed handoff cannot replace the newer record attempt status', async () => {
  const pending=[];const D=app({fetch:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))});
  const a=D.openAccela(URL_A),b=D.openAccela(URL_B);await new Promise(setImmediate);
  pending[1].resolve({ok:true,status:200});await b;
  pending[0].reject(new TypeError('Synthetic old request'));await a;
  assert.match(D.accelaSupportLine(),/handoff accepted/);
});
test('normal browser reuses the intended tab, isolates its opener and respects closed/blank targets',()=>{
  const opened=[];const windows=[];
  const D=load({open:(url,name)=>{const w={closed:false,location:{href:url},opener:{},focus(){}};opened.push([url,name]);windows.push(w);return w;}});
  D.openAccelaWindow(URL_A);D.openAccelaWindow(URL_B);
  assert.equal(opened.length,1);assert.equal(windows[0].location.href,URL_B);assert.equal(windows[0].opener,null);
  windows[0].closed=true;D.openAccelaWindow(URL_A);assert.equal(opened.length,2);
  D.CONFIG.ACCELA.WINDOW_NAME='_blank';D.openAccelaWindow(URL_B);D.openAccelaWindow(URL_A);
  assert.equal(opened.length,4);assert.equal(opened[3][1],'_blank');
});
test('a refused cross-origin navigation never retries the stale window name',()=>{
  const calls=[];
  const location={};Object.defineProperty(location,'href',{set(){throw new DOMException('Synthetic navigation refusal','SecurityError');}});
  const w={closed:false,location,opener:{},focus(){}};
  const D=load({open:(...args)=>{calls.push(args);return calls.length===1?w:null;}});
  D.openAccelaWindow(URL_A);D.openAccelaWindow(URL_B);D.openAccelaWindow(URL_A);
  assert.deepEqual(calls,[[URL_A,'accelaRecord'],[URL_B,'_blank','noopener'],[URL_A,'_blank','noopener']]);
  assert.equal(w.opener,null);
  assert.match(D.accelaSupportLine(),/isolated Accela tab requested/);
});
test('the confirmed module and exact record key reach list and detail links for every registered view',()=>{
  const D=load({location:{search:'?module=Permitting',protocol:'http:',href:'http://localhost/?module=Permitting'}});
  assert.equal(D.applyModuleOverride(),'Permitting');
  for(const [index,view] of D.REVIEW_TYPES.entries()) {
    const p=D.makePermit('SYNTH-2099-'+String(index+1).padStart(5,'0'));
    p.accela_id1='99XX1';p.accela_id2='00000';p.accela_id3=String(index+1).padStart(5,'0');
    for(const [place,html] of [['list',D.renderOneRecord(p)],['details',D.drawerActionsHtml(p,D.accelaLinkFor(p))]]) {
      const href=/<a class="pid(?: [^"]*)?" href="([^"]+)"/.exec(html);
      assert.ok(href,view.id+' '+place+' has a record link');
      const url=new URL(href[1].replace(/&amp;/g,'&'));
      assert.equal(url.searchParams.get('module'),'Permitting',view.id+' '+place);
      assert.equal(url.searchParams.get('mode'),'list');
      assert.deepEqual(['ID1','ID2','ID3'].map(k=>url.searchParams.get(k)),[p.accela_id1,p.accela_id2,p.accela_id3],view.id+' '+place+' identity');
    }
  }
});
test('6.49: a module typed in another case is stored and linked in its known spelling', () => {
  const D = load({location: {search: '?module=permitting', protocol: 'http:', href: 'http://localhost/?module=permitting'}});
  assert.equal(D.applyModuleOverride(), 'Permitting');
  assert.equal(D.CONFIG.ACCELA.DEFAULT_MODULE, 'Permitting');
  const p = D.makePermit('SYNTH-2099-00001');
  p.accela_id1 = '99XX1'; p.accela_id2 = '00000'; p.accela_id3 = '00001';
  const href = /<a class="pid(?: [^"]*)?" href="([^"]+)"/.exec(D.renderOneRecord(p));
  assert.equal(new URL(href[1].replace(/&amp;/g, '&')).searchParams.get('module'), 'Permitting');
  // An unknown module keeps the spelling typed.
  const E = load({location: {search: '?module=Building', protocol: 'http:', href: 'http://localhost/?module=Building'}});
  assert.equal(E.applyModuleOverride(), 'Building');
});
test('6.51: Permitting is the default module when nobody has chosen one', () => {
  const D = load({location: {search: '', protocol: 'http:', href: 'http://localhost/'}});
  D.applyModuleOverride();
  assert.equal(D.CONFIG.ACCELA.DEFAULT_MODULE, 'Permitting');
  const p = D.makePermit('SYNTH-2099-00002');
  p.accela_id1 = '99XX1'; p.accela_id2 = '00000'; p.accela_id3 = '00002';
  const href = /<a class="pid(?: [^"]*)?" href="([^"]+)"/.exec(D.renderOneRecord(p));
  assert.equal(new URL(href[1].replace(/&amp;/g, '&')).searchParams.get('module'), 'Permitting');
});
