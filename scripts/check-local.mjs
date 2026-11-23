// Use the official Forge validator and bundler without signing into Atlassian.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cliRequire = createRequire(require.resolve('@forge/cli/package.json'));
const { validate } = cliRequire('@forge/manifest');
const { NativeUIBundler } = cliRequire('@forge/bundler/out/nativeui');
const result = await validate();
if (result.errors.length) {
  console.error(result.errors);
  process.exit(1);
}
console.log('Forge manifest validation passed.');
const logger = { debug() {}, info() {}, warn: console.warn, error: console.error };
await new NativeUIBundler(logger).bundleResources([{ key: 'field-editor', path: 'src/edit.jsx' }, { key: 'field-view', path: 'src/view.jsx' }]);
console.log('Forge UI bundle passed.');
