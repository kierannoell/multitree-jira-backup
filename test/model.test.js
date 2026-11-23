import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tree, encode, decode, changeParents } from '../src/model.js';

test('two branches round trip without creating cross-parent relationships', () => {
  const value = encode(['digital', 'operations'], { digital: ['product', 'data'], operations: ['planning'] });
  assert.deepEqual(value.pathKeys, ['digital/data', 'digital/product', 'operations/planning']);
  assert.equal(value.pathKeys.includes('operations/product'), false);
  const state = decode(value);
  assert.deepEqual(encode(state.parents, state.children), value);
});
test('removing and re-adding a parent does not resurrect its children', () => {
  const state = changeParents({ parents: ['digital', 'operations'], children: { digital: ['product'], operations: ['planning'] } }, ['operations']);
  assert.deepEqual(changeParents(state, ['operations', 'digital']).children.digital, []);
  assert.deepEqual(state.children.operations, ['planning']);
});
test('rejects wrong-parent children and unknown parents', () => {
  assert.throws(() => encode(['digital'], { digital: ['planning'] }));
  assert.throws(() => encode(['missing'], {}));
});
test('empty selections clear the field; parent-only paths survive', () => {
  assert.equal(encode([], {}), null);
  assert.deepEqual(encode(['digital'], {}).pathKeys, ['digital']);
  assert.deepEqual(decode(null), { parents: [], children: {} });
});
test('renames preserve searchable identities', () => {
  const renamed = structuredClone(tree); renamed[0].label = 'Technology';
  const original = encode(['digital'], { digital: ['product'] });
  const state = decode(original, renamed);
  const updated = encode(state.parents, state.children, renamed);
  assert.deepEqual(updated.pathKeys, original.pathKeys);
  assert.equal(updated.display, 'Technology → Product');
});
test('unknown or removed saved options block editing instead of dropping data', () => {
  assert.throws(() => decode({ version: 2, paths: [] }));
  assert.throws(() => decode({ version: 1, paths: [{ ids: ['digital', 'removed'] }] }));
  assert.throws(() => decode({ version: 1, paths: [{ ids: ['digital', ''] }] }));
});
