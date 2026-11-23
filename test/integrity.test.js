import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,addOption} from '../src/config.js';
import {createFieldStore} from '../src/field-store.js';
import {createHistory} from '../src/history.js';
import {createLibrary} from '../src/tree-library.js';
import {runIntegrityScan} from '../src/integrity.js';
function memoryStore(){const data=new Map();return {data,get:async k=>structuredClone(data.get(k)),set:async(k,v,o)=>{if(o?.keyPolicy==='FAIL_IF_EXISTS'&&data.has(k))throw Error('exists');data.set(k,structuredClone(v));},delete:async k=>{data.delete(k);}};}
async function setup(){
  const store=memoryStore();const history=createHistory({store});const jira=new Map();
  const readContextConfig=async({fieldId,contextId})=>{const k=`${fieldId}:${contextId}`;if(k.endsWith(':404'))throw Error('HTTP 404');return jira.has(k)?structuredClone(jira.get(k)):null;};
  const fields=createFieldStore({store,history,now:()=>'2026-11-09T10:00:00Z',assertAdmin:async()=>{},readContextConfig:async({contextId})=>jira.get(`customfield_10110:${contextId}`)??null});
  const req=(ctx,payload)=>({payload,context:{accountId:'a',extension:{entryPoint:'contextConfig',fieldId:'customfield_10110',fieldContextId:ctx}}});
  const listEntries=async prefix=>[...store.data].filter(([k])=>k.startsWith(prefix)).map(([key,value])=>({key,value:structuredClone(value)}));
  const scan=()=>runIntegrityScan({store,listEntries,readContextConfig,now:()=>'T'});
  return {store,jira,fields,req,scan,history};
}
test('healthy field and template report ok',async()=>{
  const s=await setup();
  const r=await s.fields.save(s.req(1,{configuration:defaultConfig(),baseRevision:0}));s.jira.set('customfield_10110:1',r.pointer);
  const lib=createLibrary({store:s.store,history:s.history,list:async()=>[],assertAdmin:async()=>{},newId:()=>'t1',now:()=>'T'});
  await lib.save({payload:{name:'Tree',configuration:defaultConfig()},context:{accountId:'a'}});
  const out=await s.scan();
  assert.equal(out.fields,1);assert.equal(out.templates,1);assert.equal(out.action,0);assert.equal(out.review,0);assert.equal(out.ok,2);
});
test('scan flags pointer drift, unlinked contexts, broken records and legacy templates',async()=>{
  const s=await setup();
  const a=await s.fields.save(s.req(1,{configuration:defaultConfig(),baseRevision:0}));s.jira.set('customfield_10110:1',a.pointer);
  await s.fields.save(s.req(1,{configuration:addOption(defaultConfig(),'','New'),baseRevision:1}));   // Jira not updated: behind
  await s.fields.save(s.req(2,{configuration:defaultConfig(),baseRevision:0}));                        // never linked
  s.store.data.set('mcms-field:customfield_10110:3',{revision:1,tree:{version:2,tierLabels:[],tree:[]}}); // corrupt
  s.store.data.set('mcms-field:customfield_10110:404',{revision:1,tree:{version:2,tierLabels:['A'],tree:[{id:'x',label:'X'}]}});
  s.store.data.set('mcms-template:old',{id:'old',name:'Legacy',configuration:defaultConfig(),revision:2});
  s.store.data.set('mcms-field:customfield_10110:1:lock',true);
  const out=await s.scan();
  const by=id=>out.findings.filter(f=>f.id===id).map(f=>f.detail).join(' | ');
  assert.match(by('customfield_10110:1'),/version 1 but storage holds version 2/);
  assert.match(by('customfield_10110:2'),/no configuration for this context/);
  assert.match(by('customfield_10110:3'),/cannot be read/);
  assert.match(by('customfield_10110:404'),/did not return this context/);
  assert.match(by('old'),/Saved before v0.7/);
  assert.equal(out.fields,4,'lock keys are not scanned');
  assert.equal(out.findings[0].status,'action','most serious first');
  assert.ok(out.action>=1 && out.review>=3);
});
test('scan never writes',async()=>{
  const s=await setup();await s.fields.save(s.req(1,{configuration:defaultConfig(),baseRevision:0}));
  const before=JSON.stringify([...s.store.data]);await s.scan();assert.equal(JSON.stringify([...s.store.data]),before);
});
