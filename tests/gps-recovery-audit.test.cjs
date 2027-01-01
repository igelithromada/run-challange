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
