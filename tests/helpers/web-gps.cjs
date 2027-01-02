const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module'),ts=require('typescript');
const React=require('react');
const root=path.resolve(__dirname,'../..');
const blank={__esModule:true,default:()=>null};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function text(node){if(typeof node==='string'||typeof node==='number')return String(node);if(Array.isArray(node))return node.map(text).join('');return node?.props?text(node.props.children):'';}
function find(n,p){if(!n)return;if(Array.isArray(n)){for(const c of n){const r=find(c,p);if(r)return r;}return;}if(p(n))return n;return find(n.props?.children,p);}
function createWebGps({saved,onFinished,confirm=()=>true,type='běh',initialEnabled=true}={}){
 let now=1_000_000,hook=0,nextTimer=0,nextWatch=0,enabled=initialEnabled,permission='granted',rejectWakeLock=false,requests=0,locationRequests=0;
 let lastWatch=null;const slots=[],effects=[],timers=new Map(),watches=new Map(),locks=[],storage=new Map();
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 if(saved)localStorage.setItem(`lhota-recovery-v1:owner:${type}:gps`,JSON.stringify(saved));
 const react={...React,useState:initial=>{const i=hook++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef:initial=>{const i=hook++;return slots[i]||(slots[i]={current:initial});},useEffectEvent:fn=>{const i=hook++;const slot=slots[i]??(slots[i]={current:fn,callback:(...args)=>slot.current(...args)});slot.current=fn;return slot.callback;},useEffect:(fn,deps)=>{const i=hook++,prev=slots[i];if(!prev||!deps||deps.some((v,j)=>v!==prev.deps[j]))effects.push(()=>{prev?.cleanup?.();slots[i]={deps,cleanup:fn()};});}};
 const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
 Object.defineProperty(doc,'hidden',{get:()=>doc.visibilityState==='hidden'});
 const win=Object.assign(new EventTarget(),{setInterval:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms,repeat:true});return id;},clearInterval:id=>timers.delete(id),setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms,repeat:false});return id;},clearTimeout:id=>timers.delete(id)});
 class Clock extends Date{static now(){return now;}}
 const position=(extra={})=>({coords:{latitude:49,longitude:18,accuracy:5,speed:0,altitude:null,altitudeAccuracy:null,...extra},timestamp:now});
 const geo={watchPosition(yes,no,options){assert.equal(options.enableHighAccuracy,true);assert.equal(options.maximumAge,0);lastWatch={yes,no};watches.set(++nextWatch,lastWatch);return nextWatch;},clearWatch(id){watches.delete(id);},getCurrentPosition(yes,no,options){assert.equal(options.maximumAge,0);locationRequests++;if(permission!=='granted')no({code:1});else if(!enabled)no({code:2});else yes(position());}};
 const navigator={geolocation:geo,permissions:{query:async()=>({state:permission})},wakeLock:{async request(kind){assert.equal(kind,'screen');requests++;if(rejectWakeLock)throw Error('Energy saving');const lock=Object.assign(new EventTarget(),{released:false,async release(){if(this.released)return;this.released=true;this.dispatchEvent(new Event('release'));}});locks.push(lock);return lock;}}};
 const globals={console,Date:Clock,Intl,URL,File,Blob,process:{env:{}},document:doc,window:win,navigator,localStorage};
 const cache=new Map();const overrides={react,'./InstallPwaPrompt':blank,'./NativeGpsRecorder':blank,'./LiveTrackToggle':blank,'../lib/nativeGps':{hasNativeGps:()=>false},'./AppConfirmation':{requestConfirmation:async(...args)=>confirm(...args)}};
 function load(f){const filename=path.resolve(root,f);if(cache.has(filename))return cache.get(filename).exports;const m={exports:{}};cache.set(filename,m);const requireFile=Module.createRequire(filename);const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{...globals,module:m,exports:m.exports,require:n=>{if(n in overrides)return overrides[n];if(n.startsWith('.'))for(const ext of ['.ts','.tsx']){const f=path.resolve(path.dirname(filename),n+ext);if(fs.existsSync(f))return load(f);}return requireFile(n);}},{filename});return m.exports;}
 const Component=load('app/components/ActivityRecorder.tsx').WebActivityRecorder;
 const recovery=load('app/lib/activityRecovery.ts');
 const render=()=>{hook=0;const tree=Component({type,ownerUid:'owner',onFinished});effects.splice(0).forEach(fn=>fn());return tree;};
 const status=()=>find(render(),n=>n.type?.name==='ActivityGpsStatus').props;
 const metrics=()=>find(render(),n=>n.type?.name==='ActivityMeasurementMetrics').props;
 const click=label=>{const b=find(render(),n=>n.type==='button'&&text(n).trim()===label);assert.ok(b,`Missing button ${label}: ${text(render())}`);return b.props.onClick();};
 const advance=ms=>{now+=ms;};
 const emitFix=(ms=0,extra={})=>{advance(ms);assert.equal(watches.size,1,'expected exactly one active GPS watch');[...watches.values()][0].yes(position(extra));return render();};
 const acquire=()=>{for(let i=0;i<3&&status().status!=='GPS aktivní';i++)emitFix(1000);assert.equal(status().status,'GPS aktivní');};
 const tick=async ms=>{const entries=[...timers.entries()].filter(([,t])=>t.ms===ms);assert.ok(entries.length,`Missing timer ${ms}`);for(const [id,t] of entries){if(!timers.has(id))continue;if(!t.repeat)timers.delete(id);t.fn();}await flush();return render();};
 return {render,status,metrics,click,advance,emitFix,acquire,tick,flush,text:()=>text(render()),recovery:()=>recovery.readRecorderDraft('owner',type),visibility(value){doc.visibilityState=value;doc.dispatchEvent(new Event('visibilitychange'));return render();},focus(){win.dispatchEvent(new Event('focus'));},pagehide(){win.dispatchEvent(new Event('pagehide'));},setEnabled(v){enabled=v;},setPermission(v){permission=v;},rejectWakeLock(v){rejectWakeLock=v;},get watchCount(){return nextWatch;},get activeWatches(){return watches.size;},get lastWatch(){return lastWatch;},get position(){return position();},get requests(){return requests;},get locationRequests(){return locationRequests;},get locks(){return locks;},emitError(code){assert.equal(watches.size,1);[...watches.values()][0].no({code});return render();},dispose(){for(const slot of slots)slot?.cleanup?.();}};
}
module.exports={createWebGps,find,text,flush};

