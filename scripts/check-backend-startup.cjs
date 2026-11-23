const path=require('node:path');
const {createRequire}=require('node:module');
const cliRequire=createRequire(require.resolve('@forge/cli/package.json'));
const bundlerRequire=createRequire(cliRequire.resolve('@forge/bundler/package.json'));
const {getCommonWebpackConfig}=cliRequire('@forge/bundler/out/config/common');
const webpack=bundlerRequire('webpack');
const config=getCommonWebpackConfig({appDirectory:process.cwd(),entryPoints:[{name:'resolver',path:'src/resolver.js'},{name:'search-suggestions',path:'src/search-suggestions.js'}]});
config.target='node18';config.output.filename='[name].cjs';
config.module.rules.push({test:/\.m?js$/,resolve:{fullySpecified:false}});
webpack(config,async(error,stats)=>{
 try{
  if(error)throw error;
  if(stats.hasErrors())throw new Error(stats.toString({all:false,errors:true}));
  const {handler}=require(path.join(config.output.path,'resolver.cjs'));
  if(typeof handler!=='function')throw new Error('Missing backend handler.');
  try{await handler({call:{functionKey:'loadHierarchy',payload:{}},context:{extension:{}}});throw new Error('Expected context validation.');}
  catch(e){if(!e.message.includes('Missing field context'))throw e;}
  const suggestions=require(path.join(config.output.path,'search-suggestions.cjs'));
  if(typeof suggestions.handler!=='function')throw new Error('Missing search suggestions handler.');
  const empty=await suggestions.handler({fieldId:'not-a-field',searchAlias:'Tier1',query:''});
  if(!Array.isArray(empty) || empty.length)throw new Error('Suggestions must return [] for an invalid field.');
  for(const key of ['loadFieldTree','saveFieldTree','currentLabels','getTree','backupAll','backupStatus']){
   try{await handler({call:{functionKey:key,payload:{}},context:{extension:{}}});throw new Error(`Expected ${key} to refuse without context.`);}
   catch(e){if(/Expected /.test(e.message))throw e;}
  }
  console.log('Compiled Forge backend startup and dispatch passed (resolver + search suggestions).');
 }catch(e){console.error(e);process.exitCode=1;}
});
