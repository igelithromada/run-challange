package cz.dolnilhota.pohybu.preview;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import java.util.function.BooleanSupplier;

/** Requests Android's own location-settings resolution, never changes settings silently. */
final class GpsSettingsResolver {
 private final Activity activity;
 private final int requestCode;
 private int generation=0;
 private boolean pending=false,showing=false;
 GpsSettingsResolver(Activity activity,int requestCode){this.activity=activity;this.requestCode=requestCode;}

 boolean pending(){return pending;}
 static boolean gpsEnabled(Context context){
  try{
   LocationManager manager=context.getSystemService(LocationManager.class);
   return manager!=null&&manager.isLocationEnabled()&&manager.isProviderEnabled(LocationManager.GPS_PROVIDER);
  }catch(Exception e){return false;}
 }
 // Cancel asynchronous checks if the card is closed or the activity goes
 // into background. An already visible system dialog owns its own result.
 void cancelCheck(){if(!showing){generation++;pending=false;}}
 void complete(){generation++;pending=false;showing=false;}
 void destroy(){complete();}

 void request(BooleanSupplier stillCurrent){
  if(pending||!stillCurrent.getAsBoolean()||gpsEnabled(activity))return;
  pending=true;final int attempt=++generation;
  // If Google Play services does not respond, still offer Android settings.
  new Handler(Looper.getMainLooper()).postDelayed(()->openSettings(attempt,stillCurrent),6000L);
  try{
   LocationRequest request=new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY,1000L).build();
   LocationSettingsRequest settings=new LocationSettingsRequest.Builder()
     .addLocationRequest(request).setAlwaysShow(true).build();
   LocationServices.getSettingsClient(activity).checkLocationSettings(settings)
    .addOnSuccessListener(result->{
     if(!current(attempt,stillCurrent))return;
     // The actual tracker uses Android's GPS provider, not fused location.
     // If the provider is still off, offer the real Android settings screen.
     if(gpsEnabled(activity))complete();else openSettings(attempt,stillCurrent);
    })
    .addOnFailureListener(error->{
     if(!current(attempt,stillCurrent))return;
     if(gpsEnabled(activity)){complete();return;}
     if(error instanceof ResolvableApiException){
      try{
       showing=true;
       ((ResolvableApiException)error).startResolutionForResult(activity,requestCode);
       return;
      }catch(Exception ignored){showing=false;}
     }
     // Google Play services absent or no resolution available: use Android's
     // standard location settings. Never pretend that the switch was toggled.
     openSettings(attempt,stillCurrent);
    });
  }catch(Exception e){openSettings(attempt,stillCurrent);}
 }
 private boolean current(int attempt,BooleanSupplier stillCurrent){
  if(attempt!=generation||!pending||showing)return false;
  if(activity.isFinishing()||activity.isDestroyed()||!stillCurrent.getAsBoolean()){complete();return false;}
  return true;
 }
 private void openSettings(int attempt,BooleanSupplier stillCurrent){
  if(!current(attempt,stillCurrent))return;
  if(gpsEnabled(activity)){complete();return;}
  try{
   showing=true;
   activity.startActivityForResult(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS),requestCode);
  }catch(Exception e){complete();}
 }
}
