import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { defaultConfig, addOption } from '../src/config.js';
const require=createRequire(import.meta.url);
const cliRequire=createRequire(require.resolve('@forge/cli/package.json'));
const YAML=cliRequire('yaml');
import { encode, writePaths } from '../src/model.js';
// Smoke-test the portable expression logic. Jira's interpreter still requires a live acceptance test.
const expression = YAML.parse(fs.readFileSync(new URL('../manifest.yml',import.meta.url),'utf8')).modules['jira:customFieldType'][0].edit.validation.expression;
const accepts = (value, configuration = null) => vm.runInNewContext(expression,{value,configuration});
test('manifest expression accepts clear, legacy, and three-tier values',()=>{
  assert.equal(accepts(null),true);
  assert.equal(accepts(encode(['digital'],{digital:['product']})),true);
  assert.equal(accepts(writePaths([['digital','product','discovery'],['operations','planning','capacity']])),true);
});
test('manifest expression rejects forged tier and branch indexes',()=>{
  const value=writePaths([['digital','product','discovery']]);
  const badTier=structuredClone(value);badTier.tier2=['planning'];
  assert.equal(accepts(badTier),false);
  const badBranch=structuredClone(value);badBranch.branchKeys.push('digital/planning');
  assert.equal(accepts(badBranch),false);
  const missingBranch=structuredClone(value);missingBranch.branchKeys=[];
  assert.equal(accepts(missingBranch),false);
  const badPath=structuredClone(value);badPath.pathKeys=['operations/planning/capacity'];
  assert.equal(accepts(badPath),false);
});

test('configured paths and labels are enforced independently of the sample hierarchy',()=>{
 const config=addOption(defaultConfig(),'','Portfolio A');
 const value=writePaths([['portfolio-a']],config.tree);
 assert.equal(accepts(value,config),true);
 assert.equal(accepts(value),false);
 const forged=structuredClone(value);forged.paths[0].labels=['Wrong'];forged.display='Wrong';
 assert.equal(accepts(forged,config),false);
});
