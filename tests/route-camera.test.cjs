const {test}=require('node:test');
const assert=require('node:assert/strict');
const {routeFollowOffset,routeOverviewPadding,createRouteProfileFollower}=require('../app/lib/routeCamera.ts');
const fs=require('node:fs');

test('overview fits a whole route with symmetric proportional padding',()=>{
 assert.equal(routeOverviewPadding(360,270,false),34);
 assert.equal(routeOverviewPadding(320,130,true),22);
 assert.equal(routeOverviewPadding(0,0,false),0);
 assert.equal(routeFollowOffset({x:180,y:135},{width:360,height:270}),null);
 assert.deepEqual(routeFollowOffset({x:352,y:135},{width:360,height:270}),[48,0]);
 assert.deepEqual(routeFollowOffset({x:180,y:12},{width:360,height:270}),[0,-44]);
 assert.equal(routeFollowOffset({x:180,y:12},{width:0,height:270}),null);
});

function cameraHarness() {
 let id=0,moving=false,position=[0,0],active=null,stops=0;
 const frames=new Map(),pans=[];
 const follower=createRouteProfileFollower({
  project:([x,y])=>({x:x-position[0],y:y-position[1]}),
  viewport:()=>({width:360,height:270}),
  isMoving:()=>moving,
  pan:(offset,duration)=>{moving=true;active=offset;pans.push({offset,duration});},
  stop:()=>{moving=false;active=null;stops++;follower.moveEnded(true);},
  requestFrame:callback=>{frames.set(++id,callback);return id;},
  cancelFrame:id=>frames.delete(id),
 });
 return {
  follower,pans,frames,get stops(){return stops;},
  tick(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback());},
  finish(){if(active){position=position.map((v,i)=>v+active[i]);active=null;}moving=false;follower.moveEnded(true);},
  userStart(){moving=true;follower.userAdjusted();},
  userEnd(){moving=false;follower.moveEnded(false);},
 };
}

test('scrubbing an untouched overview never moves the map, even at the edge',()=>{
 const h=cameraHarness();
 for(const x of [0,20,180,359,500,130]){h.follower.select([x,100]);h.tick();}
 assert.equal(h.pans.length,0);
 assert.equal(h.frames.size,0);
 h.follower.select(null);
});

test('manual zoom or panning enables only smooth minimal follow, coalescing rapid scrubs',()=>{
 const h=cameraHarness();
 h.userStart();
 h.follower.select([350,100]);h.tick();
 assert.equal(h.pans.length,0,'do not interrupt a manual map gesture');
 h.userEnd();h.tick();
 assert.equal(h.pans.length,1);
 assert.ok(h.pans[0].duration>=220);
 assert.deepEqual(h.pans[0].offset,[46,0]);
 for(const x of [365,410,450,500]){h.follower.select([x,100]);h.tick();}
 assert.equal(h.pans.length,1,'never restart a pan on each pointer event');
 h.finish();h.tick();
 assert.equal(h.pans.length,2);
 assert.ok(h.pans[1].duration>=220);
 assert.deepEqual(h.pans[1].offset,[150,0]);
 h.finish();h.tick();
 assert.equal(h.pans.length,2,'no repeated animation for the same point');
 h.follower.select([360,100]);h.tick();
 assert.equal(h.pans.length,2,'already visible point leaves camera alone');
});

test('releasing the graph or closing the map cancels queued/ongoing follow',()=>{
 const h=cameraHarness();
 h.follower.userAdjusted();h.follower.select([500,100]);h.follower.select(null);h.tick();
 assert.equal(h.pans.length,0);
 h.follower.select([500,100]);h.tick();
 assert.equal(h.pans.length,1);
 h.follower.select([700,100]);h.follower.select(null);h.tick();
 assert.equal(h.stops,1);
 assert.equal(h.pans.length,1);
 h.follower.select([500,100]);h.tick();
 h.follower.dispose();h.tick();
 assert.equal(h.stops,2);
 assert.equal(h.frames.size,0);
});

test('shared route map no longer snaps the camera to graph samples',()=>{
 const source=fs.readFileSync('app/components/RouteMap.tsx','utf8');
 assert.doesNotMatch(source,/panTo\(sample\.coordinate/);
 assert.match(source,/createRouteProfileFollower\(/);
 assert.match(source,/routeOverviewPadding\(width,height,compact\)/);
 assert.match(source,/instance\.panBy\(offset,\{duration,easing:/);
 assert.match(source,/follower\?\.dispose\(\)/);
});
