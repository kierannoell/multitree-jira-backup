import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {editMode} from '../src/edit-mode.js';
test('create and transition dialogs submit the value as it changes (Create-dialog bug)',()=>{
  for(const ctx of ['issue-create','issue-transition','portal-request','issue-bulk-edit']){
    assert.deepEqual(editMode(ctx),{submitOnChange:true,disableSubmitOnBlur:false,hideActionButtons:true},ctx);
  }
});
test('work item page keeps explicit confirm, no save on blur',()=>{
  assert.deepEqual(editMode('issue-view'),{submitOnChange:false,disableSubmitOnBlur:true,hideActionButtons:false});
  assert.deepEqual(editMode(undefined),editMode('issue-view'),'unknown context is treated like the work item page');
});
test('editor wires the mode into CustomFieldEdit and onChange',()=>{
  const src=fs.readFileSync(new URL('../src/edit.jsx',import.meta.url),'utf8');
  assert.match(src,/disableSubmitOnBlur=\{mode\.disableSubmitOnBlur\}/);
  assert.match(src,/if \(mode\.submitOnChange\) view\.submit\(writePaths\(next, configuration\.tree\)\)/);
  assert.match(src,/setMode\(editMode\(context\.extension\?\.renderContext\)\)/);
  assert.doesNotMatch(src,/disableSubmitOnBlur disableSubmitOnEnter/,'blur submit must not be disabled unconditionally');
});
