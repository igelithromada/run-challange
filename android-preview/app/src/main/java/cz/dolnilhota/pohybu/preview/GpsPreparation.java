package cz.dolnilhota.pohybu.preview;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import org.json.JSONException;

/** Foreground-only GPS warm-up. No service, route, timestamps or distance are saved. */
final class GpsPreparation implements LocationListener {
 private static final long LEASE_MS=8000,MAX_FIX_AGE_MS=10000;
 private final Context context;
 private final Handler timer=new Handler(Looper.getMainLooper());
 private final Runnable expire=this::stop;
 private LocationManager manager;
 private Location fix;
 private String owner="",type="";
 GpsPreparation(Context context){this.context=context;}

 JSONObject prepare(JSONObject state,String uid,String activityType)throws JSONException{
  state.put("prepareSupported",true);
  if(context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
   stop();
   return state.put("status","Poloha není povolená").put("prepareNeedsPermission",true).put("accuracy",JSONObject.NULL);
  }
  try{
   LocationManager next=context.getSystemService(LocationManager.class);
   if(next==null||!next.getAllProviders().contains(LocationManager.GPS_PROVIDER)){
    stop();return state.put("status","GPS není dostupné").put("accuracy",JSONObject.NULL);
   }
   if(!GpsSettingsResolver.gpsEnabled(context)){
    stop();return state.put("status","GPS vypnuto").put("prepareNeedsLocation",true).put("accuracy",JSONObject.NULL);
   }
   state.put("prepareNeedsLocation",false);
   if(manager==null||!uid.equals(owner)||!activityType.equals(type)){
    stop();manager=next;owner=uid;type=activityType;
    manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this,Looper.getMainLooper());
   }
   timer.removeCallbacks(expire);timer.postDelayed(expire,LEASE_MS);
   long age=fix==null?Long.MAX_VALUE:SystemClock.elapsedRealtime()-fix.getElapsedRealtimeNanos()/1000000L;
   if(fix!=null&&age>=0&&age<=MAX_FIX_AGE_MS){
    return state.put("accuracy",fix.getAccuracy()).put("status",fix.getAccuracy()<=GpsTrackFilter.GOOD_ACCURACY?"Připraveno":"Zpřesňuji polohu…");
   }
   return state.put("status","Zpřesňuji polohu…").put("accuracy",JSONObject.NULL);
  }catch(Exception e){stop();return state.put("status","GPS není dostupné").put("accuracy",JSONObject.NULL);}
 }
 void stop(){
  timer.removeCallbacks(expire);
  if(manager!=null)try{manager.removeUpdates(this);}catch(Exception ignored){}
  manager=null;fix=null;owner=type="";
 }
 @Override public void onLocationChanged(Location location){
  if(manager==null||!location.hasAccuracy()||!Float.isFinite(location.getAccuracy())||location.getAccuracy()<=0)return;
  long now=SystemClock.elapsedRealtime(),at=location.getElapsedRealtimeNanos()/1000000L;
  if(at>now||now-at>MAX_FIX_AGE_MS||(fix!=null&&at<=fix.getElapsedRealtimeNanos()/1000000L))return;
  fix=new Location(location);
 }
 @Override public void onProviderDisabled(String provider){stop();}
 @Override public void onProviderEnabled(String provider){}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
}
