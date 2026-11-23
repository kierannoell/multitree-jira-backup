import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,mergeCsv,templateCsv,setOptionActive,activePaths,exportCsv,prepareConfig} from '../src/config.js';
import {optionsAtTier,readPaths,writePaths,selectTier} from '../src/model.js';
test('remove hides a branch from new choices but preserves existing paths and labels',()=>{
 const base=defaultConfig(),removed=setOptionActive(base,'digital',false);
 assert.ok(removed.allowedPathKeys.includes('digital/product/discovery'));
 assert.deepEqual(optionsAtTier([],1,removed.tree).map(p=>p[0].id),['operations']);
 const existing=writePaths([['digital','product','discovery']],base.tree);
 assert.deepEqual(readPaths(existing,removed.tree),[['digital','product','discovery']]);
 assert.equal(writePaths(readPaths(existing,removed.tree),removed.tree).display,existing.display);
 assert.ok(optionsAtTier(readPaths(existing,removed.tree),3,removed.tree).some(p=>p.at(-1).id==='discovery'));
 assert.ok(!optionsAtTier(readPaths(existing,removed.tree),3,removed.tree).some(p=>p.at(-1).id==='delivery'));
 assert.deepEqual(selectTier(readPaths(existing,removed.tree),1,[],removed.tree),[]);
 assert.throws(()=>selectTier([],1,[['digital']],removed.tree));
});
test('restore re-enables the same IDs and the full subtree',()=>{
 const base=defaultConfig(),restored=setOptionActive(setOptionActive(base,'digital',false),'digital',true);
 assert.deepEqual(restored,base);
});
test('replace mode keeps only imported branches active without deleting historical definitions',()=>{
 const base=defaultConfig(),result=mergeCsv(templateCsv(),base,'replace');
 assert.deepEqual(optionsAtTier([],1,result.configuration.tree).map(p=>p[0].id),['portfolio-a','portfolio-b']);
 assert.ok(result.configuration.allowedPathKeys.includes('digital/product/discovery'));
 assert.ok(result.changes.some(s=>s.includes('Remove from new selections: Digital')));
 assert.ok(!exportCsv(result.configuration).includes('"digital"'));
});
test('replacement preview is atomic and preserves source on malformed CSV',()=>{
 const base=defaultConfig(),before=JSON.stringify(base);
 assert.throws(()=>mergeCsv('tier1_label,tier3_label\nAustralia,Adelaide',base,'replace'));
 assert.equal(JSON.stringify(base),before);
});
test('reimport can restore a previously removed path',()=>{
 const base=setOptionActive(defaultConfig(),'digital',false);
 const restored=mergeCsv('tier1_id,tier1_label,tier2_id,tier2_label\ndigital,Digital,product,Product',base).configuration;
 assert.ok(activePaths(restored).some(p=>p.map(n=>n.id).join('/')==='digital/product'));
 assert.ok(!activePaths(restored).some(p=>p.map(n=>n.id).join('/')==='digital/data'));
});
test('removing all roots remains a valid config that offers no new choices',()=>{
 const removed=setOptionActive(setOptionActive(defaultConfig(),'digital',false),'operations',false);
 assert.equal(activePaths(prepareConfig(removed)).length,0);
 assert.equal(optionsAtTier([],1,removed.tree).length,0);
});
test('export retains an active parent if all of its children were removed',()=>{
 const removed=setOptionActive(setOptionActive(defaultConfig(),'digital/product',false),'digital/data',false);
 const csv=exportCsv(removed);assert.ok(csv.includes('"digital","Digital","",""'));
 assert.ok(!csv.includes('"product"'));
});
