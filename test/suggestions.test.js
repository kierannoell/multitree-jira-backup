import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,prepareConfig,setOptionActive,addOption} from '../src/config.js';
import {buildSuggestions,currentLabels,createCache,MAX_SUGGESTIONS} from '../src/suggestions.js';
import {displayLines} from '../src/view-labels.js';
import {writePaths} from '../src/model.js';
import {syntheticTree} from './fixtures/synthetic-tree.js';

test('tier suggestions show labels and insert IDs',()=>{
  const s=buildSuggestions([defaultConfig()],'Tier2','');
  assert.deepEqual(s.find(x=>x.value==='product'),{value:'product',label:'Product'});
  assert.ok(s.every(x=>!x.value.includes('/')));
  assert.deepEqual(buildSuggestions([defaultConfig()],'Tier1','oper'),[{value:'operations',label:'Operations'}]);
});
test('Branch and Path suggestions use full ID paths with label paths',()=>{
  const s=buildSuggestions([defaultConfig()],'Branch','capacity');
  assert.deepEqual(s,[{value:'operations/planning/capacity',label:'Operations → Planning → Capacity Planning'}]);
  assert.ok(buildSuggestions([defaultConfig()],'Path','').some(x=>x.value==='digital/product'));
  assert.deepEqual(buildSuggestions([defaultConfig()],undefined,''),[]);
});
test('suggestions merge contexts, flag removed options and rank them last',()=>{
  const a=defaultConfig();const b=setOptionActive(addOption(defaultConfig(),'','Data Office'),'digital',false);
  const s=buildSuggestions([a,b],'Tier1','');
  assert.equal(s.find(x=>x.value==='digital').label,'Digital','active in one context is not removed');
  const onlyB=buildSuggestions([b],'Tier1','');
  assert.equal(onlyB.at(-1).label,'Digital (removed)');
  const renamed=structuredClone(a);renamed.tree[0].label='Technology';
  assert.equal(buildSuggestions([a,prepareConfig(renamed)],'Tier1','tech')[0].label,'Digital / Technology');
});
test('suggestions are capped and search by label or ID on a 367-option tree',()=>{
  const big=prepareConfig(syntheticTree());
  assert.equal(buildSuggestions([big],'Tier3','').length,MAX_SUGGESTIONS);
  assert.deepEqual(buildSuggestions([big],'Tier3','sub-function-236').map(x=>x.value),['sub-function-236']);
  assert.ok(buildSuggestions([big],'Tier1','research')[0].label.startsWith('Research'));
});
test('issue view prefers current labels by ID and falls back to the snapshot',()=>{
  const config=defaultConfig();const value=writePaths([['digital','product'],['operations','planning']],config.tree);
  const renamed=structuredClone(config);renamed.tree[0].label='Technology';
  const labels=currentLabels(prepareConfig(renamed),[...value.pathKeys,'unknown/key']);
  assert.deepEqual(Object.keys(labels).sort(),['digital/product','operations/planning']);
  assert.deepEqual(displayLines(value,labels).map(l=>l.text),['Technology → Product','Operations → Planning']);
  assert.deepEqual(displayLines(value,null).map(l=>l.text),['Digital → Product','Operations → Planning']);
  assert.deepEqual(displayLines(value,{'digital/product':['Only one']}).map(l=>l.text)[0],'Digital → Product');
  assert.deepEqual(displayLines(null,null),[]);
});
test('cache serves warm hits within TTL and reloads after expiry',async()=>{
  let t=0,loads=0;const cache=createCache({ttlMs:1000,now:()=>t});
  const load=async()=>++loads;
  assert.equal(await cache.get('k@1',load),1);assert.equal(await cache.get('k@1',load),1);
  t=1500;assert.equal(await cache.get('k@1',load),2);
  assert.equal(await cache.get('k@2',load),3,'new revision is a new key');
});
