const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createWebGps}=require('./helpers/web-gps.cjs');
test('pagehide saves elapsed time before the mobile browser is suspended',async()=>{
 const gps=createWebGps();gps.render();gps.click('Spustit běh');gps.acquire();
 gps.advance(6100);gps.pagehide();
 assert.equal(gps.recovery().running,true);
 assert.equal(gps.recovery().elapsed,6);
 gps.dispose();
 const restored=createWebGps({saved:gps.recovery()});
 restored.render();assert.equal(restored.status().status,'Pozastaveno');assert.equal(restored.metrics().seconds,6);
 restored.dispose();
});
test('a temporary timeout disappears on the next usable GPS fix',()=>{
 const gps=createWebGps();gps.render();gps.click('Spustit běh');gps.acquire();
 gps.emitError(3);assert.match(gps.text(),/GPS signál se nepodařilo získat/);
 gps.emitFix(1000);assert.doesNotMatch(gps.text(),/GPS signál se nepodařilo získat/);
 gps.dispose();
});


test('GPS fixes survive sudden interruption without a pagehide or cleanup callback',async()=>{
 const gps=createWebGps();gps.render();gps.click('Spustit běh');gps.acquire();
 // The GPS harness has no network API: positions and periodic persistence
 // must work independently of an internet connection.
 for(let i=1;i<=5;i++)gps.emitFix(5000,{latitude:49+i*0.00015,speed:3.3,accuracy:3});
 await gps.tick(1000);
 // Snapshot BEFORE unmount / pagehide, as on abrupt process termination.
 const snapshot=gps.recovery();assert.ok(snapshot.elapsed>=25);
 assert.ok(snapshot.distance>0);assert.ok(snapshot.track);
 const restored=createWebGps({saved:snapshot});
 try{
  restored.render();
  assert.equal(restored.status().status,'Pozastaveno');
  assert.equal(restored.metrics().seconds,snapshot.elapsed);
  assert.ok(restored.metrics().distanceKm>0);
  assert.equal(restored.activeWatches,0);
 }finally{gps.dispose();restored.dispose();}
});
