package cz.dolnilhota.pohybu.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;
import org.json.*;
import java.util.UUID;

public class GpsService extends Service implements LocationListener {
 static final String CHANNEL="gps_activity_v2", START="start", STOP="stop", PAUSE="pause", RESUME="resume";
 static GpsService current;
 static String launchingOwner="",launchingType="";
 private final Handler timer=new Handler(Looper.getMainLooper());
 private LocationManager manager;
 private final GpsTrackFilter filter=new GpsTrackFilter();
 private Location livePosition;
 private String owner="",type="",session="",phase="idle",status="Připraveno";
 private long accumulated=0,activeAt=0,waitAt=0,lastFix=0,lastGood=0,requestedAt=0;
 private double meters=0;
 private static final int MAX_TRACK_POINTS=3000;
 // Same compact format as the website: lat/lon x 100000, height dm or null,
 // measured distance m, segment number. Kept in private preferences until handoff.
 private JSONArray track=new JSONArray();
 private int trackSegment=0;
 private boolean trackDirty=true;
 private float accuracy=-1;
 private boolean gap=false,ended=false,subscribed=false;
 static boolean validType(String t){return "běh".equals(t)||"chůze".equals(t);}
 static boolean validUid(String u){return u!=null&&u.matches("[A-Za-z0-9_-]{1,128}");}
 static SharedPreferences prefs(Context c,String u,String t){return c.getSharedPreferences("gps_v2_"+u+"_"+("běh".equals(t)?"run":"walk"),MODE_PRIVATE);}
 static boolean active(String p){return "waiting".equals(p)||"running".equals(p)||"paused".equals(p);}
 static boolean other(String u,String t){
  return (current!=null&&!current.ended&&(!current.owner.equals(u)||!current.type.equals(t)))||
   (!launchingOwner.isEmpty()&&(!launchingOwner.equals(u)||!launchingType.equals(t)));
 }
 static JSONObject snapshot(Context c,String u,String t)throws JSONException{return snapshot(c,u,t,false);}
 static JSONObject snapshot(Context c,String u,String t,boolean includeTrack)throws JSONException{
  JSONObject s=new JSONObject();
  if(other(u,t)){return s.put("phase","idle").put("seconds",0).put("meters",0).put("accuracy",JSONObject.NULL).put("gap",false).put("status","Jiné měření").put("busyOther",true);}
  SharedPreferences p=prefs(c,u,t);
  String phase=p.getString("phase","idle"),status=p.getString("status","Připraveno");
  boolean live=current!=null&&!current.ended&&current.owner.equals(u)&&current.type.equals(t);
  boolean launching=launchingOwner.equals(u)&&launchingType.equals(t);
  if(live)current.save(false);
  phase=p.getString("phase","idle");status=p.getString("status","Připraveno");
  if(active(phase)&&!live&&!launching){
   phase="interrupted";status="Měření obnoveno po přerušení";
   p.edit().putString("phase",phase).putString("status",status).putBoolean("gap",true).commit();
  }
  if(launching&&!live){phase="waiting";status="Spouštím GPS";}
  s.put("phase",phase).put("status",status).put("seconds",p.getLong("seconds",0)).put("meters",(double)p.getFloat("meters",0))
   .put("accuracy",p.getFloat("accuracy",-1)<0?JSONObject.NULL:p.getFloat("accuracy",-1)).put("gap",p.getBoolean("gap",false)).put("busyOther",false)
   .put("trackAvailable",p.getInt("trackCount",0)>0);
  if(includeTrack)s.put("track",new JSONArray(p.getString("track","[]")));
  if(live&&current.livePosition!=null)s.put("position",new JSONArray().put(current.livePosition.getLongitude()).put(current.livePosition.getLatitude()));
  return s;
 }
 static boolean hasDraft(Context c,String u,String t){return !"idle".equals(prefs(c,u,t).getString("phase","idle"));}
 static void stopForOtherOwner(String next){
  if(current!=null&&!current.ended&&!current.owner.equals(next))current.finish("Měření ukončeno při změně účtu",true);
  if(!launchingOwner.isEmpty()&&!launchingOwner.equals(next)){launchingOwner="";launchingType="";}
 }
 private final Runnable tick=new Runnable(){public void run(){
  if(ended)return;
  long now=SystemClock.elapsedRealtime();
  if("waiting".equals(phase)&&now-waitAt>=GpsTrackFilter.ACQUIRE_TIMEOUT){if(accumulated>0){gap=true;phase="paused";status="GPS nedostupné";unsubscribe();save(true);notifyState();}else{finish("GPS stále není dostatečně přesná. Zkus to znovu venku.",true);return;}}
  if("running".equals(phase)&&lastGood>0&&now-lastGood>10000){gap=true;status="Slabý nebo chybějící GPS signál";filter.reset();lastGood=0;}
  if(now-requestedAt>=43200000){finish("Měření ukončeno po 12 hodinách",true);return;}
  save(false);timer.postDelayed(this,1000);
 }};
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent==null){stopSelf();return START_NOT_STICKY;}
  String action=intent.getAction();
  if(!START.equals(action)){
   if(current==this&&!ended&&session.equals(intent.getStringExtra("session")))command(action);
   else if(current!=this)stopSelf();
   return START_NOT_STICKY;
  }
  if(current!=null&&!current.ended)return START_NOT_STICKY;
  String u=intent.getStringExtra("owner"),t=intent.getStringExtra("type");
  if(!validUid(u)||!validType(t)||!u.equals(launchingOwner)||!t.equals(launchingType)){stopSelf();return START_NOT_STICKY;}
  owner=u;type=t;launchingOwner="";launchingType="";current=this;
  session=UUID.randomUUID().toString();ended=false;phase="waiting";status="Zpřesňuji polohu…";
  requestedAt=waitAt=SystemClock.elapsedRealtime();accumulated=0;activeAt=0;meters=0;accuracy=-1;gap=false;track=new JSONArray();trackSegment=0;trackDirty=true;filter.reset();livePosition=null;lastFix=lastGood=0;
  try{
   getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL,"Měření sportovní aktivity",NotificationManager.IMPORTANCE_LOW));
   startForeground(1,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
   manager=getSystemService(LocationManager.class);
   save(true);
   subscribe();timer.post(tick);
  }catch(Exception e){finish("GPS se nepodařilo spustit",true);}
  return START_NOT_STICKY;
 }
 private void subscribe(){
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED||manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER))throw new IllegalStateException("GPS unavailable");
  if(!subscribed){manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this,Looper.getMainLooper());subscribed=true;}
 }
 private void unsubscribe(){if(subscribed&&manager!=null){try{manager.removeUpdates(this);}catch(Exception ignored){}subscribed=false;}}
 private void freezeTime(){if(activeAt>0){accumulated+=Math.max(0,SystemClock.elapsedRealtime()-activeAt);activeAt=0;}}
 private long seconds(){return Math.max(0,(accumulated+(activeAt>0?SystemClock.elapsedRealtime()-activeAt:0))/1000);}
 private PendingIntent action(String action,int request){
  return PendingIntent.getService(this,request,new Intent(this,GpsService.class).setAction(action).putExtra("session",session),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
 }
 private Notification notification(){
  PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Dolní Lhota – "+("běh".equals(type)?"běh":"chůze")).setContentText(status).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open);
  if("running".equals(phase))b.addAction(new Notification.Action.Builder(null,"Pozastavit",action(PAUSE,2)).build());
  if("paused".equals(phase))b.addAction(new Notification.Action.Builder(null,"Pokračovat",action(RESUME,3)).build());
  PendingIntent confirm=PendingIntent.getActivity(this,4,new Intent(this,StopGpsActivity.class).putExtra("session",session),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  b.addAction(new Notification.Action.Builder(null,"Ukončit",confirm).build());return b.build();
 }
 private void notifyState(){try{getSystemService(NotificationManager.class).notify(1,notification());}catch(Exception ignored){}}
 boolean matchesSession(String candidate){return !ended&&session.equals(candidate);}
 void command(String cmd){
  if(ended)return;
  if(STOP.equals(cmd)){finish("Měření dokončeno",false);return;}
  if(PAUSE.equals(cmd)&&"running".equals(phase)){freezeTime();phase="paused";status="Pozastaveno";filter.reset();lastFix=lastGood=0;unsubscribe();save(true);notifyState();}
  if(RESUME.equals(cmd)&&"paused".equals(phase)){
   phase="waiting";status="Zpřesňuji polohu…";waitAt=SystemClock.elapsedRealtime();lastFix=lastGood=0;filter.reset();livePosition=null;accuracy=-1;
   try{subscribe();}catch(Exception e){phase="paused";status="GPS nedostupné";gap=true;}
   save(true);notifyState();
  }
 }
 @Override public void onLocationChanged(Location location){
  if(ended||(!"waiting".equals(phase)&&!"running".equals(phase)))return;
  long now=SystemClock.elapsedRealtime(),at=location.getElapsedRealtimeNanos()/1000000L;
  if(at<waitAt||at>now+1000||now-at>15000||at<=lastFix)return;
  lastFix=at;accuracy=location.hasAccuracy()?location.getAccuracy():999;
  double speed=location.hasSpeed()&&(!location.hasSpeedAccuracy()||location.getSpeedAccuracyMetersPerSecond()<=1.0)?location.getSpeed():Double.NaN;
  GpsTrackFilter.Fix fix=new GpsTrackFilter.Fix(location.getLatitude(),location.getLongitude(),accuracy,at,speed);
  if(!GpsTrackFilter.valid(fix))return;
  GpsTrackFilter.Decision decision=filter.observe(fix);
  if(decision.gap){gap=true;lastGood=0;}
  if(filter.lastGoodAt>=0)lastGood=filter.lastGoodAt;
  if("waiting".equals(phase)){
   if(!"anchor".equals(decision.kind)){status="Zpřesňuji polohu…";return;}
   phase="running";status="GPS aktivní";activeAt=now;lastGood=at;livePosition=new Location(location);recordPoint(location,true);save(true);notifyState();return;
  }
  if("ignored".equals(decision.kind))return;
  if(accuracy<=GpsTrackFilter.MAX_ACCURACY)livePosition=new Location(location);
  status="poor".equals(decision.kind)||accuracy>GpsTrackFilter.MAX_ACCURACY?"Slabý GPS signál":"waiting".equals(decision.kind)?"Zpřesňuji polohu…":"GPS aktivní";
  if("anchor".equals(decision.kind))recordPoint(location,true);
  else if("refine".equals(decision.kind))refinePoint(location);
  else if("move".equals(decision.kind)){meters+=decision.meters;recordPoint(location,false);}
  save(false);
 }
 @Override public void onProviderDisabled(String provider){if(!ended&&active(phase)){freezeTime();gap=true;phase="paused";status="GPS vypnuto";filter.reset();unsubscribe();save(true);notifyState();}}
 @Override public void onProviderEnabled(String provider){}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 private Object elevation(Location location){
  if(location.hasAltitude()&&Double.isFinite(location.getAltitude())&&location.getAltitude()>=-500&&location.getAltitude()<=10000
    &&(!location.hasVerticalAccuracy()||location.getVerticalAccuracyMeters()<=35))return Math.round(location.getAltitude()*10);
  return JSONObject.NULL;
 }
 private void refinePoint(Location location){
  JSONArray last=track.optJSONArray(track.length()-1);
  if(last==null)return;
  try{
   track.put(track.length()-1,new JSONArray().put(Math.round(location.getLatitude()*100000)).put(Math.round(location.getLongitude()*100000)).put(elevation(location)).put(last.optLong(3)).put(last.optInt(4)));
   trackDirty=true;
  }catch(JSONException ignored){}
 }
 private void recordPoint(Location location,boolean newSegment){
  long lat=Math.round(location.getLatitude()*100000),lon=Math.round(location.getLongitude()*100000);
  long distance=Math.round(meters);
  if(Math.abs(lat)>9000000||Math.abs(lon)>18000000||distance<0||distance>1000000)return;
  Object elevation=elevation(location);
  if(newSegment&&track.length()>0)trackSegment++;
  JSONArray last=track.optJSONArray(track.length()-1);
  if(last!=null&&!newSegment&&last.optLong(0)==lat&&last.optLong(1)==lon&&last.optLong(3)==distance)return;
  if(track.length()>=MAX_TRACK_POINTS){
   JSONArray smaller=new JSONArray();
   for(int i=0;i<track.length();i++)if(i==0||i==track.length()-1||i%2==0)smaller.put(track.optJSONArray(i));
   track=smaller;
  }
  track.put(new JSONArray().put(lat).put(lon).put(elevation).put(distance).put(trackSegment));
  trackDirty=true;
 }
 private void save(boolean sync){
  if(!validUid(owner)||!validType(type))return;
  SharedPreferences.Editor e=prefs(this,owner,type).edit().putString("phase",phase).putString("status",status)
   .putLong("seconds",seconds()).putFloat("meters",(float)meters).putFloat("accuracy",accuracy).putBoolean("gap",gap);
  if(trackDirty){
   e.putString("track",track.toString()).putInt("trackCount",track.length());
   trackDirty=false;
  }
  if(sync)e.commit();else e.apply();
 }
 private void finish(String reason,boolean interrupted){
  if(ended)return;ended=true;freezeTime();phase=interrupted?"interrupted":"finished";status=reason;gap=gap||interrupted;timer.removeCallbacksAndMessages(null);unsubscribe();filter.reset();save(true);if(current==this)current=null;stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
 }
 @Override public void onDestroy(){if(!ended&&current==this)finish("Měření přerušeno systémem",true);super.onDestroy();}
}

