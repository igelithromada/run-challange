const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const vm=require('node:vm');
const {performance}=require('node:perf_hooks');

function load(file, dependencies, globals={}){
 const module={exports:{}};
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(source,{module,exports:module.exports,require:name=>{assert.ok(name in dependencies,name);return dependencies[name];},Date,URLSearchParams,AbortSignal,setTimeout,clearTimeout,setInterval,clearInterval,...globals});
 return module.exports;
}
test('50,000 Firestore documents: only modified rows are decoded, hidden rows and order stay correct',()=>{
 const {mergeSnapshotRows}=load('app/lib/useSharedFirestoreQuery.ts',{'react':{},'firebase/auth':{},'./firebase':{},'firebase/firestore':{}});
 let decodes=0;
 const docs=Array.from({length:50000},(_,i)=>({id:String(i),data:()=>{decodes++;return {km:i,deleting:i===49999};}}));
 const first=mergeSnapshotRows(docs,new Set());
 assert.equal(decodes,50000);assert.equal(first.data.length,49999);
 decodes=0;
 const changed={id:'123',data:()=>{decodes++;return {km:7};}};
 const nextDocs=[changed,...docs.slice(0,123),...docs.slice(124)];
 const start=performance.now();
 const next=mergeSnapshotRows(nextDocs,new Set(['123']),first.rows);
 console.log('Incremental snapshot: 50,000 documents, '+decodes+' decoded, '+(performance.now()-start).toFixed(1)+' ms');
 assert.equal(decodes,1);assert.equal(next.data.length,49999);
 assert.equal(next.data[0].km,7);assert.equal(next.data[1],first.data[0]);assert.equal(next.rows.get('49999'),null);
 const removed=mergeSnapshotRows(nextDocs.slice(1),new Set(['123']),next.rows);
 assert.equal(removed.rows.has('123'),false);
 const restored=mergeSnapshotRows([...nextDocs.slice(0,-1),{id:'49999',data:()=>({km:8})}],new Set(['49999']),next.rows);
 assert.equal(restored.data.length,50000);assert.equal(restored.data.at(-1).km,8);
});
test('visible cards share one points timer, deduplicate pending records and clean up on unmount',async()=>{
 const timeouts=new Map(),intervals=new Map(),listeners=new Map(),calls=[],cleanup=[];
 let id=0,now=1000,release;
 class Clock extends Date{static now(){return now;}}
 const target={hidden:false,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
 const auth={currentUser:{uid:'viewer',getIdToken:async()=> 'token'}};
 const {usePointScore}=load('app/lib/usePointScore.ts',{'react':{useEffect:fn=>cleanup.push(fn()),useState:init=>[init,()=>{}]},'./useAuthUid':{useAuthUid:()=>auth.currentUser?.uid},'./firebase':{auth}},{
 Date:Clock,document:target,window:target,
 setTimeout:fn=>{timeouts.set(++id,fn);return id;},clearTimeout:key=>timeouts.delete(key),
 setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:key=>intervals.delete(key),
 fetch:async url=>{calls.push(url);return new Promise(resolve=>{release=()=>resolve({ok:true,json:async()=>({score:{records:[]}})});});}
 });
 const rules={test:true};
 usePointScore('owner','a',true,1,rules);usePointScore('owner','b',true,1,rules);
 assert.equal(intervals.size,1);assert.equal(timeouts.size,1);assert.equal(listeners.size,2);
 const flush=()=>{for(const [k,fn] of [...timeouts]){timeouts.delete(k);fn();}};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 flush();await settle();assert.equal(calls.length,1);assert.match(calls[0],/id=a&id=b/);
 usePointScore('owner','a',true,1,rules);assert.equal(timeouts.size,0);
 release();await settle();assert.equal(timeouts.size,0);
 // A record earning zero is also cached; it must not trigger more requests.
 usePointScore('owner','a',true,1,rules);assert.equal(timeouts.size,0);
 now+=61000;target.hidden=true;for(const tick of intervals.values())tick();assert.equal(timeouts.size,0);
 target.hidden=false;for(const tick of intervals.values())tick();assert.equal(timeouts.size,1);
 flush();await settle();assert.equal(calls.length,2);release();await settle();
 for(const dispose of cleanup)dispose();
 assert.equal(intervals.size,0);assert.equal(listeners.size,0);
});
test('all fixed reaction palettes meet text and boundary contrast in dark and light themes',()=>{
 const css=fs.readFileSync('app/appearance.css','utf8');
 const block=css.slice(css.indexOf('/* Shared semantic control palette.'),css.indexOf('/* Keep reaction types visible'));
 const tokens=text=>Object.fromEntries([...text.matchAll(/--(social-[\w-]+):(#(?:[\da-f]{6}|[\da-f]{3}));/gi)].map(m=>[m[1],m[2]]));
 const dark=tokens(block.slice(0,block.indexOf('html[data-theme="white"]')));
 const light={...dark,...tokens(block.slice(block.indexOf('html[data-theme="white"]')))};
 const lum=hex=>{if(hex.length===4)hex='#'+[...hex.slice(1)].map(c=>c+c).join('');return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);};
 const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 for(const colors of [dark,light]){
  for(const [ink,bg,border] of [['neutral','neutral','neutral'],['like','like','like'],['like','like-idle','like'],['comment','comment','comment'],['comment-idle','comment-idle','comment-idle'],['photo','photo','photo']]){
   const text=ratio(colors['social-'+ink+'-ink'],colors['social-'+bg+'-bg']);
   const edge=ratio(colors['social-'+border+'-border'],colors['social-'+bg+'-bg']);
   assert.ok(text>=4.5,ink+' text '+text);assert.ok(edge>=3,bg+' edge '+edge);
  }
 }
});
