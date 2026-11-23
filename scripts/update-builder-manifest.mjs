import fs from 'node:fs';
import {createRequire} from 'node:module';
import {defaultConfig} from '../src/config.js';
const require=createRequire(import.meta.url);
const cliRequire=createRequire(require.resolve('@forge/cli/package.json'));
const YAML=cliRequire('yaml');
const manifest=YAML.parse(fs.readFileSync('manifest.yml','utf8'));
const field=manifest.modules['jira:customFieldType'][0];
const defaults=defaultConfig();
const fallback=JSON.stringify(defaults.allowedPathKeys);
const expressions=[1,2,3,4,5].map(tier=>{
 const check=`value.paths.filter(p => p.ids.length >= ${tier}).every(p => value.tier${tier}.includes(p.ids[${tier-1}])) && value.tier${tier}.every(id => value.paths.some(p => p.ids.length >= ${tier} && p.ids[${tier-1}] == id))`;
 return tier>2?`(value.tier${tier} == null ? value.paths.every(p => p.ids.length < ${tier}) : (${check}))`:`(${check})`;
});
const prefixes=`([p.ids[0]]).concat(p.ids.length >= 2 ? [p.ids.slice(0,2).join('/')] : []).concat(p.ids.length >= 3 ? [p.ids.slice(0,3).join('/')] : []).concat(p.ids.length >= 4 ? [p.ids.slice(0,4).join('/')] : []).concat(p.ids.length >= 5 ? [p.ids.join('/')] : [])`;
// Membership and label checks run only when the context configuration carries that data:
// legacy v1 inline configs have both; v2 pointers carry allowedPathKeys only while small.
// configuration == null means the unconfigured sample tree. Structural checks always run.
const member=`(configuration == null ? ${fallback}.includes(p.ids.join('/')) : (configuration.allowedPathKeys == null || configuration.allowedPathKeys.includes(p.ids.join('/'))))`;
const labelled=`(configuration == null || configuration.pathLabels == null || p.labels.join(' → ') == configuration.pathLabels[p.ids.join('/')])`;
field.edit.validation.expression=`value == null || (value.version == 1 && value.paths.length > 0 && value.paths.length <= 50 && value.paths.every(p => ${member} && p.labels.length == p.ids.length && ${labelled}) && ${expressions.join(' && ')} && value.pathKeys.length == value.paths.length && value.pathKeys.every(k => value.paths.some(p => p.ids.join('/') == k)) && value.paths.every(p => value.pathKeys.includes(p.ids.join('/'))) && (value.branchKeys == null || (value.paths.every(p => ${prefixes}.every(k => value.branchKeys.includes(k))) && value.branchKeys.every(k => value.paths.some(p => ${prefixes}.includes(k))))) && value.display == value.paths.map(p => p.labels.join(' → ')).join('; '))`;
field.resolver={function:'hierarchy-resolver'};
field.contextConfig={resource:'hierarchy-builder',layout:'basic'};
field.description='Configurable multi-select cascading hierarchy with CSV import';
manifest.modules.function=[{key:'hierarchy-resolver',handler:'resolver.handler'},{key:'search-suggestions',handler:'search-suggestions.handler'}];
// JQL suggestions: labels shown, permanent IDs inserted (src/search-suggestions.js).
field.searchSuggestions={function:'search-suggestions'};
// Node.js 24 LTS (upstream end of life 30 April 2028).
manifest.app.runtime={name:'nodejs24.x'};
manifest.permissions={scopes:['read:custom-field-contextual-configuration:jira','read:permission:jira','storage:app']};
manifest.modules['jira:adminPage']=[{key:'mcms-tree-manager',title:'MultiTree Manager',resource:'hierarchy-builder',resolver:{function:'hierarchy-resolver'}}];
const props=field.schema.properties;
for(const tier of [4,5])props[`tier${tier}`]={type:'array',uniqueItems:true,items:{type:'string'},searchAlias:`Tier${tier}`};
for(const name of ['tier1','tier2','tier3','tier4','tier5','branchKeys','pathKeys'])props[name].searchSuggestionsEnabled=true;
props.paths.maxItems=50;
props.paths.items.properties.ids.maxItems=5;props.paths.items.properties.labels.maxItems=5;
manifest.resources=manifest.resources.filter(r=>r.key!=='hierarchy-builder');
manifest.resources.push({key:'hierarchy-builder',path:'static/builder'});
fs.writeFileSync('manifest.yml',YAML.stringify(manifest,{lineWidth:0}));
