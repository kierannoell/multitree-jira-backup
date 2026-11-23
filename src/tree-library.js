import { prepareConfig, exportCsv, mergeCsv } from './config.js';
import { compactTree, expandTree } from './storage.js';
import { withLock } from './field-store.js';
export const TREE_PREFIX='mcms-template:';
export function copyTreeToField(template, current) {
  const source=prepareConfig(template);
  // Preserve historical field IDs while replacing the choices offered to new selections.
  const next=mergeCsv(exportCsv(source),current,'replace').configuration;
  function orderLike(nodes,templateNodes){
    const active=templateNodes.filter(n=>n.active!==false);
    const sorted=active.map(n=>nodes.find(existing=>existing.id===n.id)).filter(Boolean);
    for(const node of sorted)orderLike(node.children,active.find(n=>n.id===node.id).children);
    nodes.splice(0,nodes.length,...sorted,...nodes.filter(n=>!sorted.includes(n)));
  }
  orderLike(next.tree,source.tree);
  next.tierLabels=[...source.tierLabels];
  while(next.tierLabels.length<current.tierLabels.length)next.tierLabels.push(current.tierLabels[next.tierLabels.length]);
  return prepareConfig(next,current);
}
// Stored record: {id,name,revision,archived,updatedAt,updatedBy,tree:<compact v2>}.
// Records saved by v0.5–v0.6 hold a full `configuration` instead; both are read.
const storedTree=record=>record.tree || record.configuration;
export function expandRecord(record){const {tree,configuration,...meta}=record;return {...meta,configuration:expandTree(storedTree(record))};}
export function summarise(record){
  const {tree,configuration,...meta}=record;const stored=storedTree(record);
  let count=0;const visit=nodes=>{for(const n of nodes||[]){if(n.active!==false)count++;visit(n.children);}};visit(stored?.tree);
  return {...meta,tierLabels:[...(stored?.tierLabels||[])],optionCount:count};
}
export function createLibrary({store,list,assertAdmin,newId,now,history}) {
  const key=id=>{if(typeof id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(id))throw new Error('Invalid tree ID.');return TREE_PREFIX+id;};
  const writeLocked=(recordKey,action)=>withLock(store,recordKey,action,'This tree is being saved. Wait a moment and refresh the library.');
  return {
    // Summaries only: large trees are fetched one at a time with get().
    async list(request){await assertAdmin(request);return (await list()).map(summarise);},
    async get(request){await assertAdmin(request);const record=await store.get(key(request.payload?.id));if(!record)throw new Error('Tree not found. Refresh the library.');return expandRecord(record);},
    async save(request){
      await assertAdmin(request);
      const p=request.payload || {};const name=typeof p.name==='string'?p.name.trim():'';
      if(!name || name.length>80 || /[\x00-\x1f]/.test(name))throw new Error('Enter a tree name of 1–80 characters.');
      const configuration=prepareConfig(p.configuration);const tree=compactTree(configuration);
      const id=p.id || newId();const recordKey=key(id);return writeLocked(recordKey,async()=>{const previous=await store.get(recordKey);
      if(p.id && !previous)throw new Error('Tree not found. Refresh the library.');
      if(previous && p.revision!==previous.revision)throw new Error('This tree changed. Refresh the library before saving. Export your draft to keep it.');
      if(previous?.archived)throw new Error('Restore the tree before editing it.');
      const record={id,name,tree,revision:(previous?.revision || 0)+1,archived:false,updatedAt:now(),updatedBy:request.context?.accountId || null};
      // Trees saved before v0.7 have no history yet: keep their last state as the first entry.
      if(history && previous && !(await history.list({kind:'template',id})).some(e=>e.revision===previous.revision))
        await history.record({kind:'template',id,record:{...previous,tree:storedTree(previous)}});
      await store.set(recordKey,record);
      if(history)await history.record({kind:'template',id,record,note:p.note});
      return expandRecord(record);});
    },
    async listHistory(request){await assertAdmin(request);const id=request.payload?.id;key(id);return history?history.list({kind:'template',id}):[];},
    async getVersion(request){await assertAdmin(request);const id=request.payload?.id;key(id);return history.get({kind:'template',id,revision:request.payload?.revision});},
    async archive(request){
      await assertAdmin(request);const p=request.payload || {};const recordKey=key(p.id);return writeLocked(recordKey,async()=>{const previous=await store.get(recordKey);
      if(!previous || p.revision!==previous.revision)throw new Error('This tree changed. Refresh the library.');
      if(typeof p.archived!=='boolean')throw new Error('Choose archive or restore.');
      const {configuration,...rest}=previous;
      const record={...rest,tree:rest.tree || compactTree(configuration),archived:p.archived,revision:previous.revision+1,updatedAt:now(),updatedBy:request.context?.accountId || null};
      await store.set(recordKey,record);return expandRecord(record);});
    }
  };
}
