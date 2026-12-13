package cz.dolnilhota.pohybu.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;

public class GpsService extends Service implements LocationListener {
 static final String STOP="cz.dolnilhota.pohybu.preview.STOP", PREF="gps_test", CHANNEL="gps_test_v1";
 static volatile boolean running=false;
 private final Handler timer=new Handler(Looper.getMainLooper());
 private LocationManager manager;
 private Location previous;
 private long started, firstFix, lastFix, maxGap;
 private int fixes, accepted;
 private float accuracy=0;
 private double meters;
 private String status="Připraveno";
 private final Runnable tick=new Runnable(){public void run(){if(!running)return;save();if(SystemClock.elapsedRealtime()-started>=7200000){finish("Test ukončen po 2 hodinách");}else timer.postDelayed(this,1000);}};
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent!=null&&STOP.equals(intent.getAction())){finish("Měření ukončeno");return START_NOT_STICKY;}
  if(running)return START_NOT_STICKY;
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){getSharedPreferences(PREF,MODE_PRIVATE).edit().putString("status","Je nutná přesná poloha").apply();stopSelf();return START_NOT_STICKY;}
  manager=getSystemService(LocationManager.class);
  if(manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)){getSharedPreferences(PREF,MODE_PRIVATE).edit().putString("status","Zapni GPS v telefonu").apply();stopSelf();return START_NOT_STICKY;}
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel(CHANNEL,"GPS test",NotificationManager.IMPORTANCE_LOW));
  PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,GpsActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,GpsService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification n=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Dolní Lhota – GPS test").setContentText("Měření pokračuje i se zamčeným displejem").setOngoing(true).setContentIntent(open).addAction(new Notification.Action.Builder(null,"Ukončit",stop).build()).build();
  started=SystemClock.elapsedRealtime();firstFix=0;lastFix=0;maxGap=0;fixes=0;accepted=0;meters=0;accuracy=0;previous=null;status="Čekám na GPS";
  try{
   startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
   running=true;save();
   manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this,Looper.getMainLooper());
   timer.post(tick);
  }catch(Exception e){finish("GPS se nepodařilo spustit");}
  return START_NOT_STICKY;
 }
 @Override public void onLocationChanged(Location location){
  if(!running)return;
  long now=SystemClock.elapsedRealtime(), at=location.getElapsedRealtimeNanos()/1000000L;
  if(at<started||at>now+1000||now-at>15000)return;
  if(lastFix>0&&at<=lastFix)return;
  if(firstFix==0)firstFix=at;
  if(lastFix>0)maxGap=Math.max(maxGap,at-lastFix);
  lastFix=at;fixes++;accuracy=location.hasAccuracy()?location.getAccuracy():999;
  status=accuracy<=50?"GPS měří":"Slabší GPS signál";
  if(accuracy<=50){
   accepted++;
   if(previous==null)previous=new Location(location);
   else {
    double seconds=(at-previous.getElapsedRealtimeNanos()/1000000L)/1000d;
    float delta=previous.distanceTo(location);
    if(seconds>30)previous=new Location(location);
    else if(seconds>0&&delta>=2&&delta<=250&&delta/seconds<=45){meters+=delta;previous=new Location(location);}
   }
  }
  save();
 }
 @Override public void onProviderDisabled(String provider){if(running){status="GPS vypnuto";previous=null;save();}}
 @Override public void onProviderEnabled(String provider){if(running){status="Čekám na GPS";save();}}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 private void save(){
  long now=SystemClock.elapsedRealtime();
  getSharedPreferences(PREF,MODE_PRIVATE).edit().putBoolean("active",running).putString("status",status)
   .putLong("seconds",started==0?0:Math.max(0,(now-started)/1000)).putFloat("meters",(float)meters)
   .putInt("fixes",fixes).putInt("accepted",accepted).putFloat("accuracy",accuracy)
   .putLong("firstFix",firstFix==0?0:(firstFix-started)/1000).putLong("maxGap",maxGap/1000)
   .putLong("lastAge",lastFix==0?-1:Math.max(0,(now-lastFix)/1000)).apply();
 }
 private void finish(String reason){
  running=false;status=reason;timer.removeCallbacksAndMessages(null);if(manager!=null)manager.removeUpdates(this);previous=null;save();stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
 }
 @Override public void onDestroy(){if(running)finish("Měření přerušeno systémem");super.onDestroy();}
}
