const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
function walk(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const file=path.join(dir,entry.name);return entry.isDirectory()?walk(file):[file];
 });
}
test('source inventory reports conservatively unreferenced application modules',()=>{
 const files=['app','tests','scripts','public'].filter(dir=>fs.existsSync(dir)).flatMap(walk).filter(file=>/\.(?:[cm]?js|tsx?|css|json|md|html)$/.test(file));
 const sources=files.map(file=>({file,source:fs.readFileSync(file,'utf8')}));
 const modules=sources.filter(({file})=>/^app[\\/](components|lib)[\\/]/.test(file)&&/\.tsx?$/.test(file));
 const candidates=modules.filter(module=>{
  const basename=path.basename(module.file).replace(/\.tsx?$/,'');
  // A deliberately conservative text check retains dynamic references and tests.
  return !sources.some(other=>other.file!==module.file&&other.source.includes(basename));
 });
 console.log('SOURCE AUDIT:',modules.length,'modules,',sources.length,'text sources');
 console.log('SOURCE AUDIT UNREFERENCED:',candidates.map(m=>m.file).join(', ')||'none');
 const oldRoute=sources.filter(({file,source})=>!file.includes('app/api/teams/statistics')&&source.includes('/api/teams/statistics')).map(s=>s.file);
 console.log('SOURCE AUDIT LEGACY TEAM ROUTE:',oldRoute.join(', ')||'none');
 assert.ok(modules.length>0&&sources.length>modules.length);
});
