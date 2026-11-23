const fs=require('node:fs');
const {createRequire}=require('node:module');
const cliRequire=createRequire(require.resolve('@forge/cli/package.json'));
const {getNodeBundler}=cliRequire('@forge/bundler/out/runtime');
const {NetworkWrapperProvider}=cliRequire('@forge/bundler/out/wrapper-provider');
const YAML=cliRequire('yaml');
const logger={debug(){},info(){},warn:console.warn,error:console.error};
getNodeBundler(logger,new NetworkWrapperProvider(),{readConfig:async()=>YAML.parse(fs.readFileSync('manifest.yml','utf8'))}).bundle({appDirectory:process.cwd(),entryPoints:[{name:'resolver',path:'src/resolver.js'}]}).then(()=>console.log('Forge backend bundle passed.')).catch(error=>{console.error(error.message);process.exitCode=1;});
