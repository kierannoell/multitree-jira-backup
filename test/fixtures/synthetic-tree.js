// Synthetic tree shaped like the university's: 17 portfolios → 114 functions → 236 sub-functions (367 options).
// Labels and IDs are fictional but realistically long.
const words=['Academic','Research','Student','Corporate','Digital','Finance','People','Facilities','Engagement','Quality','Governance','Library','International','Strategy','Infrastructure','Partnerships','Learning'];
const roles=['Services','Operations','Planning','Systems','Experience','Compliance','Support','Development','Analytics','Administration'];
const pad=n=>String(n).padStart(2,'0');
export function syntheticTree({portfolios=17,functions=114,subfunctions=236}={}){
  const tree=[];
  for(let p=0;p<portfolios;p++)tree.push({id:`${words[p%words.length].toLowerCase()}-portfolio-${pad(p+1)}`,label:`${words[p%words.length]} and ${roles[p%roles.length]} Portfolio`,children:[]});
  for(let f=0;f<functions;f++){const parent=tree[f%portfolios];parent.children.push({id:`${roles[f%roles.length].toLowerCase()}-function-${pad(f+1)}`,label:`${roles[f%roles.length]} ${words[(f+3)%words.length]} Function ${f+1}`,children:[]});}
  const allFunctions=tree.flatMap(p=>p.children);
  for(let s=0;s<subfunctions;s++){const parent=allFunctions[s%allFunctions.length];parent.children.push({id:`sub-function-${String(s+1).padStart(3,'0')}`,label:`${words[(s+7)%words.length]} ${roles[(s+2)%roles.length]} Sub-function ${s+1}`,children:[]});}
  return {version:1,tierLabels:['Portfolio','Function','Sub-function'],tree};
}
