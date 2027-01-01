const {test}=require('node:test');
const assert=require('node:assert/strict');
const {routeOverviewPadding,createRouteProfileFollower}=require('../app/lib/routeCamera.ts');
const {routePointAtDistance}=require('../app/lib/routeProfile.ts');
const fs=require('node:fs');

test('overview fits a whole route with symmetric proportional padding',()=>{
 assert.equal(routeOverviewPadding(360,270,false),34);
 assert.equal(routeOverviewPadding(320,130,true),22);
 assert.equal(routeOverviewPadding(0,0,false),0);
});

function cameraHarness(reduced=false) {
 let id=0,time=0,center=[18,49],marker=null,stops=0;
 const frames=new Map(),centers=[],restores=[];
 const samples=[{coordinate:[18,49],distanceKm:0,elevation:270},
  {coordinate:[18.01,49],distanceKm:1,elevation:280},
  {coordinate:[18.01,49.01],distanceKm:2,elevation:290},
  {coordinate:[18.02,49.01],distanceKm:3,elevation:300}];
 const sampleAtDistance=d=>routePointAtDistance(samples,d);
 const follower=createRouteProfileFollower({
  center:()=>center,
  setCenter:coordinate=>{center=coordinate;centers.push(coordinate);},
  setMarker:coordinate=>{marker=coordinate;},
  sampleAtDistance,
  requestFrame:callback=>{frames.set(++id,callback);return id;},
  cancelFrame:id=>frames.delete(id),
  stop:()=>{stops++;},
  restore:coordinate=>{restores.push(coordinate);center=coordinate;},
  reducedMotion:()=>reduced,
 });
 function tick(){time+=16;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));}
 return {
  follower,centers,restores,frames,sampleAtDistance,get stops(){return stops;},
  get center(){return center;},get marker(){return marker;},
  tick,settle(){for(let i=0;i<100&&frames.size;i++)tick();assert.equal(frames.size,0);}
 };
}

test('the first graph gesture smoothly centers the selected point without a manual zoom',()=>{
 const h=cameraHarness();
 const target=h.sampleAtDistance(2);
 h.follower.select(target);h.tick();
 assert.deepEqual(h.center,[18,49],'do not jump the initial camera');
 h.tick();
 assert.ok(h.center[0]>18&&h.center[0]<target.coordinate[0]);
 h.settle();
 assert.deepEqual(h.center,target.coordinate);
 assert.deepEqual(h.marker,target.coordinate);
 assert.equal(h.stops,1);
});

test('rapid pointer updates share one animation and keep marker exactly at the map center',()=>{
 const h=cameraHarness();
 h.follower.select(h.sampleAtDistance(0));h.settle();
 for(const d of [0.2,0.4,1,1.3,1.6]) h.follower.select(h.sampleAtDistance(d));
 assert.equal(h.frames.size,1);
 h.tick();assert.deepEqual(h.center,h.marker);
 assert.ok(h.center[0]>18&&h.center[0]<18.011);
 for(let i=0;i<10;i++){h.tick();assert.deepEqual(h.center,h.marker);}
 h.follower.select(h.sampleAtDistance(3));h.settle();
 assert.deepEqual(h.center,[18.02,49.01]);
 assert.deepEqual(h.marker,h.center);
 h.follower.select(h.sampleAtDistance(0));h.settle();
 assert.deepEqual(h.center,[18,49]);
 assert.deepEqual(h.marker,h.center);
 assert.equal(h.stops,1,'no competing pans');
});

test('release returns an untouched overview, manual interaction and disposal cancel animation',()=>{
 const h=cameraHarness();
 h.follower.select(h.sampleAtDistance(2));h.tick();
 h.follower.select(null);assert.equal(h.frames.size,0);
 assert.equal(h.marker,null);assert.deepEqual(h.restores,[[18,49]]);
 h.follower.select(h.sampleAtDistance(1));h.tick();
 h.follower.userAdjusted();assert.equal(h.frames.size,0);
 assert.equal(h.marker,null);assert.equal(h.restores.length,1);
 h.follower.select(h.sampleAtDistance(3));h.tick();
 h.follower.dispose();assert.equal(h.frames.size,0);assert.equal(h.marker,null);
 h.follower.select(h.sampleAtDistance(1));assert.equal(h.frames.size,0);
});

test('respect reduced motion without losing centered marker',()=>{
 const h=cameraHarness(true);
 const target=h.sampleAtDistance(3);
 h.follower.select(target);h.tick();
 assert.deepEqual(h.center,target.coordinate);
 assert.deepEqual(h.marker,target.coordinate);
 assert.equal(h.frames.size,0);
});

test('shared map uses the same frame-follow controller in preview and detail without animated pan restarts',()=>{
 const source=fs.readFileSync('app/components/RouteMap.tsx','utf8');
 assert.doesNotMatch(source,/panBy\(|panTo\(/);
 assert.match(source,/createRouteProfileFollower\(/);
 assert.match(source,/routeOverviewPadding\(width,height,compact\)/);
 assert.match(source,/instance\.jumpTo\(\{center\}/);
 assert.match(source,/sampleAtDistance:distance=>routePointAtDistance\(displaySamples,distance\)/);
 assert.match(source,/follower\?\.dispose\(\)/);
});
