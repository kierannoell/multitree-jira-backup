export function configurationSelector(extension) {
  const fieldId=extension?.fieldId;
  if(typeof fieldId!=='string' || !/^customfield_\d+$/.test(fieldId)) throw new Error('Missing field context.');
  if(extension.fieldContextId != null && /^\d+$/.test(String(extension.fieldContextId))) return {fieldId,query:new URLSearchParams({fieldContextId:String(extension.fieldContextId),maxResults:'2'}).toString()};
  const issueId=extension.issue?.id;
  if(issueId != null && /^\d+$/.test(String(issueId))) return {fieldId,query:new URLSearchParams({issueId:String(issueId),maxResults:'2'}).toString()};
  const project=extension.project?.id || extension.project?.key;
  const issueType=extension.issue?.typeId;
  if(project && issueType && /^\d+$/.test(String(issueType))) return {fieldId,query:new URLSearchParams({projectKeyOrId:String(project),issueTypeId:String(issueType),maxResults:'2'}).toString()};
  throw new Error('Cannot determine the field configuration for this issue.');
}
