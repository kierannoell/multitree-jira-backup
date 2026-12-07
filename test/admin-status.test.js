import {test} from 'node:test';
import assert from 'node:assert/strict';
import { dashboardItems, overallStatus, runtimeStatus, diagnostics, STATUS, CHANGE_GUIDE } from '../src/admin-status.js';
const today='2026-11-09T00:00:00Z';
const find=(items,key)=>items.find(i=>i.key===key);

test('library is never reported healthy without a successful request', () => {
  const items=dashboardItems({today});
  assert.equal(find(items,'library').status,STATUS.UNCHECKED);
  assert.notEqual(overallStatus(items),STATUS.OK);
});
test('successful library request reports ok even with zero trees', () => {
  const items=dashboardItems({today,library:{state:'ok',count:0,at:'10:00'}});
  assert.equal(find(items,'library').status,STATUS.OK);
  assert.match(find(items,'library').detail,/0 saved trees/);
});
test('library failure is action required and makes overall action required', () => {
  const items=dashboardItems({today,environment:'PRODUCTION',library:{state:'failed',error:'HTTP 500'}});
  assert.equal(find(items,'library').status,STATUS.ACTION);
  assert.equal(overallStatus(items),STATUS.ACTION);
});
test('unsaved changes and busy operations are surfaced', () => {
  const items=dashboardItems({today,dirty:true,busy:true});
  assert.equal(find(items,'draft').status,STATUS.REVIEW);
  assert.ok(find(items,'operation'));
  assert.equal(find(dashboardItems({today}),'operation'),undefined);
});
test('environment: preview, development and production are distinguished', () => {
  assert.equal(find(dashboardItems({today,preview:true}),'environment').status,STATUS.REVIEW);
  assert.equal(find(dashboardItems({today,environment:'DEVELOPMENT'}),'environment').status,STATUS.REVIEW);
  assert.equal(find(dashboardItems({today,environment:'PRODUCTION'}),'environment').status,STATUS.OK);
  assert.equal(find(dashboardItems({today}),'environment').status,STATUS.UNCHECKED);
});
test('runtime status follows end-of-life date', () => {
  assert.equal(runtimeStatus('2026-01-01','2027-04-30').status,STATUS.OK);
  assert.equal(runtimeStatus('2026-12-01','2027-04-30').status,STATUS.REVIEW);
  assert.equal(runtimeStatus('2027-05-01','2027-04-30').status,STATUS.ACTION);
  assert.equal(runtimeStatus('not a date','2027-04-30').status,STATUS.UNCHECKED);
});
test('dependency checks are never claimed from inside Jira', () => {
  assert.equal(find(dashboardItems({today,library:{state:'ok',count:2,at:'x'},environment:'PRODUCTION'}),'dependencies').status,STATUS.UNCHECKED);
});
test('diagnostics exclude hierarchy content, errors and identities', () => {
  const items=dashboardItems({today,library:{state:'failed',error:'Secret Tree Name failed for user abc-123'}});
  const report=JSON.stringify(diagnostics({items,environment:'PRODUCTION',moduleKey:'mcms-tree-manager',libraryCount:3,userAgent:'UA',today}));
  assert.ok(!report.includes('Secret Tree Name'));
  assert.ok(!report.includes('abc-123'));
  assert.match(report,/"version":"0.7.4"/);
  assert.match(report,/"savedTreeCount":3/);
});
test('change guide separates admin tasks from developer tasks', () => {
  assert.ok(CHANGE_GUIDE.some(([,dev])=>dev===false));
  assert.ok(CHANGE_GUIDE.some(([,dev])=>dev===true));
});

test('integrity scan is unchecked until run, then reflects findings without leaking IDs',()=>{
  assert.equal(find(dashboardItems({today}),'integrity').status,STATUS.UNCHECKED);
  const result={fields:3,templates:2,action:0,review:1,ok:4,findings:[{id:'customfield_10110:1',detail:'Secret Tree'}]};
  const items=dashboardItems({today,integrity:{state:'ok',at:'10:00',result}});
  assert.equal(find(items,'integrity').status,STATUS.REVIEW);
  assert.equal(find(dashboardItems({today,integrity:{state:'ok',at:'x',result:{...result,action:1}}}),'integrity').status,STATUS.ACTION);
  assert.equal(find(dashboardItems({today,integrity:{state:'ok',at:'x',result:{...result,review:0}}}),'integrity').status,STATUS.OK);
  assert.equal(find(dashboardItems({today,integrity:{state:'failed',error:'HTTP 500'}}),'integrity').status,STATUS.ACTION);
  const report=JSON.stringify(diagnostics({items,integrity:{state:'ok',result},today}));
  assert.match(report,/"integrity":\{"fields":3/);
  assert.ok(!report.includes('customfield_10110') && !report.includes('Secret Tree'));
});
