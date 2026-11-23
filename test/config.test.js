import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig, prepareConfig, mergeCsv, exportCsv, templateCsv, parseCsv, addOption} from '../src/config.js';
import {writePaths,readPaths,selectTier,optionsAtTier} from '../src/model.js';
import {configurationSelector} from '../src/config-context.js';
test('template imports independent branches and preserves existing paths',()=>{
 const base=defaultConfig();const {configuration,changes}=mergeCsv(templateCsv(),base);
 assert.ok(changes.length>0);assert.ok(configuration.allowedPathKeys.includes('portfolio-a/product/discovery'));
 assert.ok(configuration.allowedPathKeys.includes('portfolio-b/planning/capacity'));
 for(const key of base.allowedPathKeys)assert.ok(configuration.allowedPathKeys.includes(key));
});
test('export and reimport is idempotent with quoted commas, unicode and doubled quotes',()=>{
 let base=addOption(defaultConfig(),'digital','Research, "Design" & UX');
 const exported=exportCsv(base);const imported=mergeCsv('\uFEFF'+exported,base);
 assert.deepEqual(imported.configuration,base);assert.deepEqual(imported.changes,[]);
 assert.ok(exported.includes('"Research, ""Design"" & UX"'));
});
test('missing IDs generate stable identities; duplicate rows are merged',()=>{
 const base=defaultConfig();const text='tier1_label,tier2_label\nPortfolio A,Product\nPortfolio A,Product\n';
 const first=mergeCsv(text,base).configuration;const second=mergeCsv(text,first);
 assert.deepEqual(second.configuration,first);assert.deepEqual(second.changes,[]);
});
test('explicit IDs rename labels without changing stored path identities',()=>{
 const base=defaultConfig();const value=writePaths([['digital','product','discovery']]);
 const updated=mergeCsv('tier1_id,tier1_label,tier2_id,tier2_label\ndigital,Technology,product,Product\n',base).configuration;
 assert.deepEqual(readPaths(value,updated.tree),[['digital','product','discovery']]);
 assert.equal(writePaths(readPaths(value,updated.tree),updated.tree).display,'Technology → Product → Discovery');
});
test('malformed CSV reports errors before changing the draft',()=>{
 const base=defaultConfig();const before=JSON.stringify(base);
 for(const text of ['tier1_label,tier3_label\nA,C','tier1_label,tier1_label\nA,A','tier1_id,tier1_label\na,','tier1_label\n"unclosed','tier1_label\nA,B','tier1_id,tier1_label\na,A\na,B'])assert.throws(()=>mergeCsv(text,base));
 assert.equal(JSON.stringify(base),before);
 assert.throws(()=>parseCsv('x'.repeat(200001)));
});
test('configuration forbids removing or moving existing paths and invalid IDs',()=>{
 const base=defaultConfig();const changed=structuredClone(base);changed.tree.shift();
 assert.throws(()=>prepareConfig(changed,base));
 assert.throws(()=>mergeCsv('tier1_id,tier1_label\nbad/id,Example',base));
 assert.throws(()=>addOption(base,'digital/product/discovery','Too deep'));
});
test('five tiers work with custom hierarchy and existing branches stay independent',()=>{
 let config=defaultConfig();config.tierLabels.push('Capability','Service');
 config=addOption(config,'digital/product/discovery','Research');
 config=addOption(config,'digital/product/discovery/research','Interviews');
 const selections=[['digital','product','discovery','research','interviews']];
 assert.equal(optionsAtTier(selections,5,config.tree).length,1);
 const value=writePaths(selections,config.tree);assert.deepEqual(value.tier5,['interviews']);
 assert.deepEqual(readPaths(value,config.tree),selections);
 assert.deepEqual(selectTier(selections,3,[],config.tree),[['digital','product']]);
});
test('configuration queries are scoped and never fetch every context',()=>{
 assert.match(configurationSelector({fieldId:'customfield_10110',issue:{id:'10120'}}).query,/issueId=10120/);
 assert.match(configurationSelector({fieldId:'customfield_10110',fieldContextId:10020}).query,/fieldContextId=10020/);
 assert.match(configurationSelector({fieldId:'customfield_10110',project:{id:'10000'},issue:{typeId:'10069'}}).query,/projectKeyOrId=10000/);
 assert.throws(()=>configurationSelector({fieldId:'customfield_10110'}));
 assert.throws(()=>configurationSelector({fieldId:'../secret',issue:{id:'100'}}));
});
test('spreadsheet formulas are neutralised on export, including leading whitespace',()=>{
 const base=defaultConfig();base.tree[0].label='   =HYPERLINK("https://example.com")';
 const csv=exportCsv(base);
 assert.ok(csv.includes("'   =HYPERLINK"));
});

 test('CSV tier names update together with options and appear in preview',()=>{
 const base=defaultConfig();const result=mergeCsv('tier1_label,tier2_label,tier3_label,tier4_label,tier1_name,tier2_name,tier3_name,tier4_name\nAustralia,SA,Adelaide,Demo Street,Country,State,Town,Street\nAustralia,VIC,Melbourne,Demo Road,,,,\n',base);
 assert.deepEqual(result.configuration.tierLabels,['Country','State','Town','Street']);
 assert.ok(result.changes.includes('Rename tier 1: Portfolio → Country'));
 assert.deepEqual(mergeCsv(exportCsv(result.configuration),result.configuration).configuration,result.configuration);
 assert.deepEqual(base.tierLabels,['Portfolio','Function','Subfunction']);
 });
 test('CSV rejects conflicting or overlong tier names atomically',()=>{
 const base=defaultConfig();
 assert.throws(()=>mergeCsv('tier1_label,tier1_name\nA,Country\nB,Portfolio',base),/Conflicting names/);
 assert.throws(()=>mergeCsv('tier1_label,tier1_name\nA,'+'x'.repeat(61),base),/60 characters/);
 assert.deepEqual(base.tierLabels,['Portfolio','Function','Subfunction']);
 });
