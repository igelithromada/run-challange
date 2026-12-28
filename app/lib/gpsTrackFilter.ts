/** GPS quality filter. Keep in sync with Android GpsTrackFilter.java. */
export type GpsFix={lat:number;lon:number;accuracy:number;timestamp:number;altitude:number|null;speed:number|null};
export type GpsDecision={kind:"waiting"|"poor"|"ignored"|"anchor"|"refine"|"hold"|"move";meters:number;gap:boolean};
export const GPS_GOOD_ACCURACY=10;
export const GPS_FALLBACK_ACCURACY=15;
export const GPS_MAX_ACCURACY=25;
export const GPS_ACQUIRE_TIMEOUT=60000;
const GAP_MS=10000;
export function gpsDistance(a:GpsFix,b:GpsFix){
  const rad=Math.PI/180;
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function validGpsFix(p:GpsFix){
  return Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&Number.isFinite(p.accuracy)&&p.accuracy>0&&Number.isFinite(p.timestamp);
}
export class GpsTrackFilter {
  private anchor:GpsFix|null=null;
  private candidate:GpsFix|null=null;
  private gate:GpsFix|null=null;
  private gateCount=0;
  private gateFirst=0;
  private waitSince:number|null=null;
  private lastSeen=-Infinity;
  private moved=false;
  lastGoodAt:number|null=null;
  reset(){
    this.anchor=this.candidate=this.gate=null;
    this.gateCount=this.gateFirst=0;
    this.waitSince=null;this.lastSeen=-Infinity;this.lastGoodAt=null;this.moved=false;
  }
  observe(p:GpsFix):GpsDecision{
    let gap=false;
    const out=(kind:GpsDecision["kind"],meters=0):GpsDecision=>({kind,meters,gap});
    if(!validGpsFix(p)||p.timestamp<=this.lastSeen)return out("ignored");
    this.lastSeen=p.timestamp;
    if(this.lastGoodAt!==null&&p.timestamp-this.lastGoodAt>GAP_MS&&this.anchor){
      this.anchor=this.candidate=this.gate=null;this.gateCount=0;this.waitSince=p.timestamp;this.lastGoodAt=null;this.moved=false;gap=true;
    }
    this.waitSince??=p.timestamp;
    if(!this.anchor){
      // Three consistent fresh fixes, normally <=10m. Allow <=15m only after 20s.
      const limit=p.timestamp-this.waitSince>=20000?GPS_FALLBACK_ACCURACY:GPS_GOOD_ACCURACY;
      if(p.accuracy>limit){this.gate=null;this.gateCount=0;return out("waiting");}
      const prev=this.gate,dt=prev?(p.timestamp-prev.timestamp)/1000:0;
      if(!prev||dt>6||gpsDistance(prev,p)>prev.accuracy+p.accuracy+12*dt){
        this.gateFirst=p.timestamp;this.gateCount=1;
      }else this.gateCount++;
      this.gate=p;
      if(this.gateCount<3||p.timestamp-this.gateFirst<1500)return out("waiting");
      this.anchor=p;this.lastGoodAt=p.timestamp;this.candidate=null;this.moved=false;
      return out("anchor");
    }
    if(p.accuracy>GPS_MAX_ACCURACY){this.candidate=null;return out("poor");}
    const a=this.anchor,delta=gpsDistance(a,p),dt=(p.timestamp-a.timestamp)/1000;
    this.lastGoodAt=p.timestamp;
    // Accuracy is an uncertainty estimate, not guaranteed motion. Never add isolated jumps.
    const radius=Math.max(3,.85*Math.hypot(a.accuracy,p.accuracy));
    const stationary=p.speed!==null&&Number.isFinite(p.speed)&&p.speed>=0&&p.speed<.4;
    const moving=p.speed!==null&&Number.isFinite(p.speed)&&p.speed>=.8;
    if(!this.moved&&!moving&&p.accuracy<=a.accuracy*.7&&delta<=a.accuracy+p.accuracy){
      // Improve the stationary start (or resumed segment) without creating distance.
      this.anchor=p;this.candidate=null;return out("refine");
    }
    const threshold=stationary?radius*1.6:radius;
    if(delta<threshold||dt<=0||delta>250||delta>12*dt+a.accuracy+p.accuracy){this.candidate=null;return out("hold");}
    const c=this.candidate;
    if(c&&p.timestamp-c.timestamp<=6000&&gpsDistance(c,p)<=Math.max(delta,gpsDistance(a,c))&&gpsDistance(c,p)<=c.accuracy+p.accuracy+12*(p.timestamp-c.timestamp)/1000){
      this.anchor=p;this.candidate=null;this.moved=true;return out("move",delta);
    }
    this.candidate=p;
    return out("hold");
  }
}
