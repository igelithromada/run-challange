package cz.dolnilhota.pohybu.preview;

/** Keep in sync with the web gpsTrackFilter.ts. */
final class GpsTrackFilter {
 static final double GOOD_ACCURACY=10,FALLBACK_ACCURACY=15,MAX_ACCURACY=25;
 static final long ACQUIRE_TIMEOUT=60000,GAP_MS=10000;
 static final class Fix {
  final double lat,lon,accuracy,speed;
  final long at;
  Fix(double lat,double lon,double accuracy,long at,double speed){this.lat=lat;this.lon=lon;this.accuracy=accuracy;this.at=at;this.speed=speed;}
 }
 static final class Decision {
  final String kind;final double meters;final boolean gap;
  Decision(String kind,double meters,boolean gap){this.kind=kind;this.meters=meters;this.gap=gap;}
 }
 private Fix anchor=null,candidate=null,gate=null;
 private int gateCount=0;
 private long gateFirst=0,waitSince=-1,lastSeen=-1;
 long lastGoodAt=-1;
 private boolean moved=false;
 void reset(){anchor=candidate=gate=null;gateCount=0;gateFirst=0;waitSince=lastSeen=lastGoodAt=-1;moved=false;}
 static double distance(Fix a,Fix b){
  double rad=Math.PI/180, h=Math.pow(Math.sin((b.lat-a.lat)*rad/2),2)+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.pow(Math.sin((b.lon-a.lon)*rad/2),2);
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
 }
 static boolean valid(Fix p){return Double.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Double.isFinite(p.lon)&&Math.abs(p.lon)<=180&&Double.isFinite(p.accuracy)&&p.accuracy>0&&p.at>=0;}
 Decision observe(Fix p){
  boolean gap=false;
  if(!valid(p)||p.at<=lastSeen)return new Decision("ignored",0,false);
  lastSeen=p.at;
  if(lastGoodAt>=0&&p.at-lastGoodAt>GAP_MS&&anchor!=null){anchor=candidate=gate=null;gateCount=0;waitSince=p.at;lastGoodAt=-1;moved=false;gap=true;}
  if(waitSince<0)waitSince=p.at;
  if(anchor==null){
   double limit=p.at-waitSince>=20000?FALLBACK_ACCURACY:GOOD_ACCURACY;
   if(p.accuracy>limit){gate=null;gateCount=0;return new Decision("waiting",0,gap);}
   Fix prev=gate;double dt=prev==null?0:(p.at-prev.at)/1000d;
   if(prev==null||dt>6||distance(prev,p)>prev.accuracy+p.accuracy+12*dt){gateFirst=p.at;gateCount=1;}else gateCount++;
   gate=p;
   if(gateCount<3||p.at-gateFirst<1500)return new Decision("waiting",0,gap);
   anchor=p;lastGoodAt=p.at;candidate=null;moved=false;return new Decision("anchor",0,gap);
  }
  if(p.accuracy>MAX_ACCURACY){candidate=null;return new Decision("poor",0,gap);}
  Fix a=anchor;double delta=distance(a,p),dt=(p.at-a.at)/1000d;
  lastGoodAt=p.at;
  double radius=Math.max(3,.85*Math.hypot(a.accuracy,p.accuracy));
  boolean stationary=Double.isFinite(p.speed)&&p.speed>=0&&p.speed<.4,moving=Double.isFinite(p.speed)&&p.speed>=.8;
  if(!moved&&!moving&&p.accuracy<=a.accuracy*.7&&delta<=a.accuracy+p.accuracy){anchor=p;candidate=null;return new Decision("refine",0,gap);}
  double threshold=stationary?radius*1.6:radius;
  if(delta<threshold||dt<=0||delta>250||delta>12*dt+a.accuracy+p.accuracy){candidate=null;return new Decision("hold",0,gap);}
  Fix c=candidate;
  if(c!=null&&p.at-c.at<=6000&&distance(c,p)<=Math.max(delta,distance(a,c))&&distance(c,p)<=c.accuracy+p.accuracy+12*(p.at-c.at)/1000d){anchor=p;candidate=null;moved=true;return new Decision("move",delta,gap);}
  candidate=p;return new Decision("hold",0,gap);
 }
}
