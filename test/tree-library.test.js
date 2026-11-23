import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,prepareConfig,reorderOption,moveOption} from '../src/config.js';
import {copyTreeToField,createLibrary} from '../src/tree-library.js';
import {writePaths,readPaths,optionsAtTier} from '../src/model.js';
function fixture(admin=true){const data=new Map();let seq=0;return {data,library:createLibrary({store:{get:async k=>data.get(k),set:async(k,v,options)=>{if(options?.keyPolicy==='FAIL_IF_EXISTS' && data.has(k))throw Error('Exists');data.set(k,structuredClone(v));},delete:async k=>data.delete(k)},list:async()=>[...data.values()],assertAdmin:async()=>{if(!admin)throw Error('Forbidden');},newId:()=>`tree-${++seq}`,now:()=> '2026-11-08T12:00:00Z'})};}
test('templates create, rename, duplicate, archive and restore without sharing configuration objects',async()=>{
 const {library}=fixture();const saved=await library.save({payload:{name:'Portfolios',configuration:defaultConfig()}});
 const duplicate=await library.save({payload:{name:'Copy',configuration:saved.configuration}});
 assert.notEqual(saved.id,duplicate.id);
 const renamed=await library.save({payload:{...saved,name:'Business portfolios'}});assert.equal(renamed.revision,2);
 const archived=await library.archive({payload:{...renamed,archived:true}});assert.equal(archived.archived,true);
 await assert.rejects(library.save({payload:archived}),/Restore/);
 const restored=await library.archive({payload:{...archived,archived:false}});assert.equal(restored.archived,false);
 assert.equal((await library.list({})).length,2);
});
test('stale revisions and invalid templates do not overwrite saved trees',async()=>{
 const {library}=fixture();const saved=await library.save({payload:{name:'Tree',configuration:defaultConfig()}});
 await library.save({payload:{...saved,name:'Updated'}});
 await assert.rejects(library.save({payload:{...saved,name:'Stale'}}),/changed/);
 await assert.rejects(library.archive({payload:{...saved,archived:true}}),/changed/);
 await assert.rejects(library.save({payload:{name:'',configuration:defaultConfig()}}),/tree name/);
 assert.equal((await library.list({}))[0].name,'Updated');
});
test('all library operations enforce admin authorization before storage access',async()=>{
 const {library,data}=fixture(false);
 for(const op of ['list','save','archive'])await assert.rejects(library[op]({payload:{}}),/Forbidden/);
 assert.equal(data.size,0);
});
test('copying a template preserves historical issue paths and makes an independent field copy',()=>{
 const field=defaultConfig(),value=writePaths([['digital','product']],field.tree);
 const template=prepareConfig({version:1,tierLabels:['Country','State'],tree:[{id:'au',label:'Australia',children:[{id:'sa',label:'South Australia'}]}]});
 const copied=copyTreeToField(template,field);
 assert.deepEqual(readPaths(value,copied.tree),[['digital','product']]);
 assert.deepEqual(optionsAtTier([],1,copied.tree).map(p=>p.at(-1).id),['au']);
 copied.tree.find(n=>n.id==='au').label='Changed';assert.equal(template.tree[0].label,'Australia');
 assert.equal(field.tree[0].active,undefined);
});
test('drag reorder and keyboard moves preserve parent paths, labels and saved values',()=>{
 const base=defaultConfig();const moved=reorderOption(base,'operations','digital');
 assert.deepEqual(moved.tree.map(n=>n.id),['operations','digital']);
 assert.deepEqual(new Set(moved.allowedPathKeys),new Set(base.allowedPathKeys));
 assert.deepEqual(moved.pathLabels,base.pathLabels);
 assert.deepEqual(moveOption(moved,'operations',1),base);
 const child=reorderOption(base,'digital/data','digital/product');assert.equal(child.tree[0].children[0].id,'data');
 assert.throws(()=>reorderOption(base,'digital/product','operations/planning'),/same parent/);
 assert.deepEqual(base.tree.map(n=>n.id),['digital','operations']);
});

test('concurrent template edits serialize and reject a stale writer',async()=>{
 const {library}=fixture();const saved=await library.save({payload:{name:'Tree',configuration:defaultConfig()}});
 const results=await Promise.allSettled([library.save({payload:{...saved,name:'A'}}),library.save({payload:{...saved,name:'B'}})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await library.list({})).length,1);
});

test('template copies retain sibling ordering even when field IDs already exist',()=>{
 const field=defaultConfig();const template=reorderOption(field,'operations','digital');
 const copied=copyTreeToField(template,field);
 assert.deepEqual(copied.tree.map(n=>n.id),['operations','digital']);
 assert.deepEqual(copied.pathLabels,field.pathLabels);
});
