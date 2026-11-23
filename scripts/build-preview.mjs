// Self-contained preview HTML of the Tree Manager / field builder (no Jira, no network).
// Usage: node scripts/build-preview.mjs <out.html> [manager] [seed]
import { build } from 'esbuild';
import fs from 'node:fs/promises';
const [out='preview.html',mode='field',seed='']=process.argv.slice(2);
const result=await build({entryPoints:['builder/app.js'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',minify:true,
  define:{__PREVIEW_BUILD__:'true',__PREVIEW_MANAGER__:mode==='manager'?'true':'false'}});
const css=await fs.readFile('builder/style.css','utf8');
const seedScript=seed?`<script>${await fs.readFile(seed,'utf8')}</script>`:'';
const js=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
await fs.writeFile(out,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MultiTree preview</title><style>${css}</style></head><body><main id="app"><p>Loading hierarchy…</p></main>${seedScript}<script>${js}</script></body></html>`);
console.log(`Preview written to ${out}`);
