import { build } from 'esbuild';
import fs from 'node:fs/promises';
await fs.mkdir('static/builder',{recursive:true});
await build({entryPoints:['builder/app.js'],bundle:true,outfile:'static/builder/app.js',format:'iife',platform:'browser',target:'es2022',minify:true,define:{__PREVIEW_BUILD__:'false',__PREVIEW_MANAGER__:'false'}});
await fs.copyFile('builder/index.html','static/builder/index.html');
await fs.copyFile('builder/style.css','static/builder/style.css');
console.log('CSV hierarchy builder packaged.');
