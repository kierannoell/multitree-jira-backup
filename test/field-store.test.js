import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {defaultConfig,prepareConfig,addOption,MAX_NODES} from '../src/config.js';
import {compactTree,expandTree,buildPointer,fieldKey,POINTER_MAX_BYTES} from '../src/storage.js';
import {createFieldStore,resolveSaved} from '../src/field-store.js';
import {writePaths} from '../src/model.js';
import {syntheticTree} from './fixtures/synthetic-tree.js';
const require=createRequire(import.meta.url);
const YAML=createRequire(require.resolve('@forge/cli/package.json'))('yaml');
const expression=YAML.parse(fs.readFileSync(new URL('../manifest.yml',import.meta.url),'utf8')).modules['jira:customFieldType'][0].edit.validation.expression;
const accepts=(value,configuration=null)=>vm.runInNewContext(expression,{value,configuration});
const size=v=>new TextEncoder().encode(JSON.stringify(v)).length;

// FAIL_IF_EXISTS is atomic in KVS, so the check and write happen together here too; latency follows.
function memoryStore(){const data=new Map();return {data,get:async k=>structuredClone(data.get(k)),set:async(k,v,o)=>{if(o?.keyPolicy==='FAIL_IF_EXISTS'&&data.has(k))throw Error('exists');data.set(k,structuredClone(v));await new Promise(r=>setTimeout(r,1));},delete:async k=>{data.delete(k);}};}
function fixture({saved=null,admin=true}={}){
  const store=memoryStore();const ctx={saved};
  const fields=createFieldStore({store,now:()=>'2026-11-09T10:00:00Z',assertAdmin:async()=>{if(!admin)throw Error('Jira administrator access required.');},readContextConfig:async()=>ctx.saved});
  const request=(payload={})=>({payload,context:{accountId:'acc-1',extension:{entryPoint:'contextConfig',fieldId:'customfield_10110',fieldContextId:10220}}});
  return {store,ctx,fields,request};
}

test('real-size tree (367 options) was refused by v0.6 limits and now stores compactly',()=>{
  const config=prepareConfig(syntheticTree());
  assert.equal(config.allowedPathKeys.length,367);
  assert.ok(size(config)>24000,'full inline config exceeds the old 24 KB cap');
  const compact=compactTree(config);
  assert.ok(size(compact)<200000);
  assert.deepEqual(expandTree(compact),config);
  assert.equal(compact.tree[0].children[0].children.length>0,true);
  assert.ok(!('allowedPathKeys' in compact) && !('pathLabels' in compact));
});
test('MAX_NODES is 1500 and the stored size limit is enforced',()=>{
  assert.equal(MAX_NODES,1500);
  const ok=syntheticTree({portfolios:20,functions:400,subfunctions:1080});
  assert.equal(prepareConfig(ok).allowedPathKeys.length,1500);
  assert.throws(()=>prepareConfig(syntheticTree({portfolios:20,functions:400,subfunctions:1081})),/1500 options/);
  const long={version:1,tierLabels:['A','B'],tree:Array.from({length:30},(_,i)=>({id:`p${i}`,label:'x'.repeat(120),children:Array.from({length:49},(_,j)=>({id:`c${j}-${'y'.repeat(60)}`,label:'z'.repeat(120)}))}))};
  assert.throws(()=>prepareConfig(long),/too large/);
});
test('pointer stays under 20 KB and only carries allowedPathKeys when it fits',()=>{
  const small=defaultConfig();const key=fieldKey('customfield_10110',10220);
  const p1=buildPointer(small,key,3);
  assert.deepEqual(Object.keys(p1).sort(),['allowedPathKeys','key','revision','tierLabels','version']);
  const big=prepareConfig(syntheticTree({portfolios:20,functions:400,subfunctions:1080}));
  const p2=buildPointer(big,key,4);
  assert.equal(p2.allowedPathKeys,undefined);
  assert.ok(size(p1)<=POINTER_MAX_BYTES && size(p2)<=POINTER_MAX_BYTES);
  assert.equal(key,'mcms-field:customfield_10110:10220');
  assert.throws(()=>fieldKey('customfield_10110','../x'));
});
test('v1 inline configs keep working and migrate to KVS on next save',async()=>{
  const inline=addOption(defaultConfig(),'','Research');
  const {fields,store,ctx,request}=fixture({saved:inline});
  const loaded=await fields.load(request());
  assert.equal(loaded.source,'inline');assert.equal(loaded.migrate,true);assert.equal(loaded.revision,0);
  assert.deepEqual((await resolveSaved(store,'customfield_10110',inline)).configuration,prepareConfig(inline));
  const saved=await fields.save(request({configuration:addOption(inline,'research','Grants'),baseRevision:0}));
  assert.equal(saved.revision,1);assert.equal(saved.pointer.key,'mcms-field:customfield_10110:10220');
  assert.ok(saved.pointer.allowedPathKeys.includes('research/grants'));
  const record=store.data.get('mcms-field:customfield_10110:10220');
  assert.equal(record.updatedBy,'acc-1');assert.equal(record.tree.version,2);
  ctx.saved=saved.pointer;
  const issueSide=await resolveSaved(store,'customfield_10110',ctx.saved);
  assert.equal(issueSide.source,'kvs');assert.ok(issueSide.configuration.allowedPathKeys.includes('research/grants'));
  const reloaded=await fields.load(request());assert.equal(reloaded.pointerCurrent,true);assert.equal(reloaded.revision,1);
});
test('field saves refuse stale revisions, path removal, non-admins and the wrong module',async()=>{
  const {fields,store,request}=fixture();
  const first=await fields.save(request({configuration:defaultConfig(),baseRevision:0}));
  await assert.rejects(fields.save(request({configuration:defaultConfig(),baseRevision:0})),/Another administrator/);
  const removed=structuredClone(first.configuration);removed.tree.pop();
  await assert.rejects(fields.save(request({configuration:removed,baseRevision:1})),/cannot be removed/);
  const denied=fixture({admin:false});
  await assert.rejects(denied.fields.save(denied.request({configuration:defaultConfig(),baseRevision:0})),/administrator/);
  assert.equal(denied.store.data.size,0);
  await assert.rejects(fields.save({payload:{configuration:defaultConfig(),baseRevision:1},context:{accountId:'a',extension:{entryPoint:'edit',fieldId:'customfield_10110',fieldContextId:1}}}),/context configuration/);
  assert.equal(store.data.get('mcms-field:customfield_10110:10220').revision,1);
});
test('concurrent field saves: exactly one wins, the other is told to reload',async()=>{
  const {fields,store,request}=fixture();
  const results=await Promise.allSettled([fields.save(request({configuration:addOption(defaultConfig(),'','A'),baseRevision:0})),fields.save(request({configuration:addOption(defaultConfig(),'','B'),baseRevision:0}))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.match(results.find(r=>r.status==='rejected').reason.message,/saved by someone else|Another administrator/);
  assert.equal(store.data.get('mcms-field:customfield_10110:10220').revision,1);
  assert.ok(![...store.data.keys()].some(k=>k.endsWith(':lock')));
});
test('pointers to missing or foreign storage fail clearly instead of showing wrong options',async()=>{
  const store=memoryStore();
  await assert.rejects(resolveSaved(store,'customfield_10110',{version:2,key:'mcms-field:customfield_10110:1',revision:1}),/missing from app storage/);
  await assert.rejects(resolveSaved(store,'customfield_10110',{version:2,key:'mcms-field:customfield_99:1',revision:1}),/another field/);
  assert.equal((await resolveSaved(store,'customfield_10110',null)).source,'default');
});
test('validation: membership/labels only when present; structure always enforced',()=>{
  const big=prepareConfig(syntheticTree());
  const value=writePaths([[big.tree[0].id,big.tree[0].children[0].id]],big.tree);
  const bare={version:2,key:'mcms-field:customfield_10110:1',revision:1,tierLabels:big.tierLabels};
  assert.equal(accepts(value,bare),true,'pointer without allowedPathKeys accepts a well-formed value');
  const forged=structuredClone(value);forged.tier2=['other'];
  assert.equal(accepts(forged,bare),false,'tier index forgery still rejected');
  const badDisplay=structuredClone(value);badDisplay.display='Something else';
  assert.equal(accepts(badDisplay,bare),false);
  const withKeys={...bare,allowedPathKeys:['x']};
  assert.equal(accepts(value,withKeys),false,'membership enforced when keys are present');
  assert.equal(accepts(value,{...bare,allowedPathKeys:big.allowedPathKeys}),true);
  const relabelled=structuredClone(value);relabelled.paths[0].labels=['A','B'];relabelled.display='A → B';
  assert.equal(accepts(relabelled,{...bare,allowedPathKeys:big.allowedPathKeys}),true,'no label check without pathLabels');
  assert.equal(accepts(relabelled,big),false,'legacy v1 config still checks labels');
});
