const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
function load(file){
  const filename=path.resolve(__dirname,"..",file);
  const out={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  new Function("require","module","exports",code)(name=>name.startsWith(".")?load(path.resolve(path.dirname(filename),name+".ts")):require(name),out,out.exports);
  return out.exports;
}
const {projectedRoutePath,routeAxisLabels,formatRouteDistance}=load("app/lib/projectedRoute.ts");
const {paintRoutePath}=load("app/components/RoutePathOverlay.tsx");
const project=([x,y])=>({x:x*10,y:y*10});
test("projection preserves disconnected segments and a single starting point",()=>{
  assert.equal(projectedRoutePath([[[1,2]]],project),"M10.0,20.0");
  assert.equal(projectedRoutePath([[[1,2],[3,4]],[[6,7],[8,9]]],project),"M10.0,20.0 L30.0,40.0 M60.0,70.0 L80.0,90.0");
});
test("short routes show useful distinct distances in meters",()=>{
  assert.deepEqual(routeAxisLabels(.05),["0 m","13 m","25 m","38 m","50 m"]);
  assert.deepEqual(routeAxisLabels(.002),["0 m","1 m","2 m"]);
  assert.equal(formatRouteDistance(.05),"50 m");
  assert.equal(formatRouteDistance(8.9),"8,9 km");
});
test("live marker appears at first fix, moves on new GPS coordinates and reprojects with map",()=>{
  const node=()=>({attrs:{},style:{},setAttribute(key,value){this.attrs[key]=value;}});
  const paths=[node(),node()],current=[node(),node()],start=[node()],labels={".route-overlay-start-label":node()};
  const svg={...node(),querySelectorAll:s=>({".route-overlay-line":paths,".route-overlay-start":start,".route-overlay-current":current}[s]||[]),querySelector:s=>labels[s]};
  paintRoutePath(svg,320,240,[[[1,2]]],project,true);
  assert.equal(svg.style.visibility,"visible");
  assert.equal(current[0].attrs.cx,"10");
  assert.equal(current[1].attrs.cy,"20");
  assert.equal(start[0].attrs.cx,"10");
  paintRoutePath(svg,320,240,[[[1,2],[3,4]]],project,true);
  assert.equal(paths[0].attrs.d,"M10.0,20.0 L30.0,40.0");
  assert.equal(current[0].attrs.cx,"30");
  assert.equal(current[1].attrs.cy,"40");
  assert.equal(start[0].attrs.cx,"10");
  paintRoutePath(svg,640,480,[[[1,2],[3,4]]],c=>({x:c[0]*20,y:c[1]*20}),true);
  assert.equal(svg.attrs.viewBox,"0 0 640 480");
  assert.equal(current[1].attrs.cx,"60");
  assert.equal(current[1].attrs.cy,"80");
});
