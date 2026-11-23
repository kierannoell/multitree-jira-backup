import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readPaths, writePaths, optionsAtTier, selectTier, encode } from '../src/model.js';
const ids = nodes => nodes.map(n => n.id);

test('combined second tier only contains children of selected portfolios', () => {
  assert.deepEqual(optionsAtTier([['digital']],2).map(ids), [['digital','product'], ['digital','data']]);
  assert.equal(optionsAtTier([['digital'],['operations']],2).length,4);
  assert.equal(optionsAtTier([['digital']],3).length,0);
});
test('third tier narrows to selected functions and keeps each full path', () => {
  const choices = optionsAtTier([['digital','product'],['operations','planning']],3).map(ids);
  assert.equal(choices.length,4);
  assert.ok(choices.some(p => p.join('/') === 'operations/planning/capacity'));
  assert.ok(!choices.some(p => p.includes('reporting')));
  assert.throws(() => selectTier([['digital']],2,[['operations','planning']]));
});
test('changing a portfolio prunes all descendants without resurrecting them', () => {
  const existing = [['digital','product','discovery'],['operations','planning','capacity']];
  const kept = selectTier(existing,1,[['operations']]);
  assert.deepEqual(kept,[['operations','planning','capacity']]);
  assert.deepEqual(selectTier(kept,1,[['digital'],['operations']]),[...kept,['digital']]);
});
test('clearing a function retains its portfolio and removes third-tier values', () => {
  const updated = selectTier([['digital','product','discovery']],2,[]);
  assert.deepEqual(updated,[['digital']]);
  assert.deepEqual(writePaths(updated).tier3,[]);
});
test('adding a sibling does not remove previously selected grandchildren', () => {
  const existing = [['digital','product','discovery']];
  const updated = selectTier(existing,2,[['digital','product'],['digital','data']]);
  assert.deepEqual(updated,[...existing,['digital','data']]);
});
test('three-tier value round trips and indexes exact paths plus branch prefixes', () => {
  const paths = [['digital','product','discovery'],['operations','planning','capacity']];
  const value = writePaths(paths);
  assert.deepEqual(readPaths(value),paths);
  assert.deepEqual(value.tier3,['discovery','capacity']);
  assert.ok(value.branchKeys.includes('digital/product'));
  assert.ok(!value.pathKeys.includes('digital/product'));
  assert.ok(!value.branchKeys.includes('digital/planning'));
  assert.equal(value.paths.length,2);
});
test('existing two-tier values remain editable; unsupported paths are blocked', () => {
  const old = encode(['digital'],{digital:['product']});
  assert.deepEqual(readPaths(old),[['digital','product']]);
  assert.deepEqual(writePaths(readPaths(old)).pathKeys,old.pathKeys);
  assert.throws(() => readPaths({version:1,paths:[{ids:['digital','planning','capacity']}]}));
  assert.equal(writePaths([]),null);
});
test('cross-branch selections at different depths are all kept on save (FFT-1 regression)', () => {
  const h=[{id:'au',label:'Australia',children:[
    {id:'nsw',label:'New South Wales',children:[{id:'sydney',label:'Sydney',children:[{id:'george-st',label:'George St'}]}]},
    {id:'sa',label:'South Australia',children:[{id:'mount-barker',label:'Mount Barker',children:[{id:'demo-banksia-road',label:'Demo Banksia Road'}]}]}]}];
  let s=selectTier([],1,[['au']],h);
  s=selectTier(s,2,[['au','nsw'],['au','sa']],h);
  s=selectTier(s,3,[['au','nsw','sydney'],['au','sa','mount-barker']],h);
  s=selectTier(s,4,[['au','sa','mount-barker','demo-banksia-road']],h);
  const value=writePaths(s,h);
  assert.deepEqual(value.pathKeys,['au/nsw/sydney','au/sa/mount-barker/demo-banksia-road']);
  assert.deepEqual(value.tier3,['sydney','mount-barker']);
  assert.deepEqual(readPaths(value,h),s.map(p=>[...p]).sort((a,b)=>a.join('/').localeCompare(b.join('/'))));
});
