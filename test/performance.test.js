// Performance check with a synthetic tree shaped like the university's (17 → 114 → 236 = 367 options).
// Budgets are generous (CI machines vary); timings are printed for the record.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareConfig,exportCsv,mergeCsv,defaultConfig} from '../src/config.js';
import {compactTree,expandTree,buildPointer,fieldKey} from '../src/storage.js';
import {selectTier,writePaths,readPaths} from '../src/model.js';
import {tierPicker,dropdownMatches} from '../src/picker.js';
import {buildSuggestions} from '../src/suggestions.js';
import {RUNTIME} from '../src/admin-status.js';
import {syntheticTree} from './fixtures/synthetic-tree.js';
const time=(label,fn,runs=20)=>{fn();const t=performance.now();for(let i=0;i<runs;i++)fn();const ms=(performance.now()-t)/runs;console.log(`# perf ${label}: ${ms.toFixed(2)} ms`);return ms;};
const big=prepareConfig(syntheticTree());
const size=v=>new TextEncoder().encode(JSON.stringify(v)).length;

test('367-option tree: sizes fit storage and pointer limits',()=>{
  const compact=compactTree(big);const pointer=buildPointer(big,fieldKey('customfield_10110',1),1);
  console.log(`# perf sizes: inline v1 ${size(big)} B, compact ${size(compact)} B, pointer ${size(pointer)} B (allowedPathKeys ${pointer.allowedPathKeys?'included':'omitted'})`);
  assert.ok(size(compact)<200000);assert.ok(size(pointer)<=20000);
});
test('367-option tree: editor pickers stay fast with heavy selections',()=>{
  // Worst realistic case: every portfolio and every function selected, so tier 3 lists all 236 sub-functions.
  let s=selectTier([],1,big.tree.map(n=>[n.id]),big.tree);
  s=selectTier(s,2,big.tree.flatMap(p=>p.children.map(c=>[p.id,c.id])),big.tree);
  const t3=tierPicker(s,3,big.tree);
  assert.equal(t3.options.length,236);
  assert.equal(t3.grouped.length,114);
  const ms=time('render all three pickers (all selected)',()=>{for(const tier of [1,2,3])tierPicker(s,tier,big.tree);});
  assert.ok(ms<150,`picker build took ${ms} ms`);
  const sel=time('select tier-3 options',()=>selectTier(s,3,t3.options.slice(0,40).map(o=>o.value.split('/')),big.tree));
  assert.ok(sel<150);
});
test('367-option tree: dropdown search finds by name, parent name and ID',()=>{
  let s=selectTier([],1,big.tree.map(n=>[n.id]),big.tree);
  s=selectTier(s,2,big.tree.flatMap(p=>p.children.map(c=>[p.id,c.id])),big.tree);
  const opts=tierPicker(s,3,big.tree).options;
  assert.equal(dropdownMatches(opts,'Sub-function 17 ').length>=1,true);
  assert.deepEqual(dropdownMatches(opts,'sub-function-236').map(o=>o.value.split('/').at(-1)),['sub-function-236']);
  const parent=big.tree[0].label;
  assert.ok(dropdownMatches(opts,parent.toLowerCase()).length>0,'parent portfolio name finds its sub-functions');
  assert.equal(dropdownMatches(opts,'').length,236);
  const ms=time('dropdown search over 236 options',()=>dropdownMatches(opts,'research'));
  assert.ok(ms<50);
});
test('367-option tree: save path, storage round trip, CSV and suggestions',()=>{
  const value=writePaths(big.tree.slice(0,10).map(p=>[p.id,p.children[0].id,p.children[0].children[0].id]),big.tree);
  assert.equal(readPaths(value,big.tree).length,10);
  assert.ok(time('prepareConfig (validate whole tree)',()=>prepareConfig(big))<200);
  assert.ok(time('compact + expand round trip',()=>expandTree(compactTree(big)))<300);
  const csv=exportCsv(big);
  assert.ok(time('CSV re-import (merge, 236 rows)',()=>mergeCsv(csv,big),5)<1000);
  assert.ok(time('JQL suggestions over 3 contexts',()=>buildSuggestions([big,big,defaultConfig()],'Branch','function'))<200);
});
test('manifest runtime matches the status dashboard',()=>{
  const manifest=fs.readFileSync(new URL('../manifest.yml',import.meta.url),'utf8');
  assert.match(manifest,new RegExp(`name: ${RUNTIME.replace('.','\\.')}`));
  assert.equal(RUNTIME,'nodejs24.x');
});
