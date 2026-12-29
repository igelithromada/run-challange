package cz.dolnilhota.pohybu.preview;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.*;
import android.view.*;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.*;
import java.util.Collections;
import android.app.AlertDialog;
import android.os.Build;
import android.location.LocationManager;

public class MainActivity extends Activity {
 static final String HOST="run-challange.vercel.app";
 static final String HOME="https://"+HOST+"/";
 private WebView web;
 private final GpxHandoff gpxHandoff=new GpxHandoff(this);
 private ValueCallback<Uri[]> chooser;
 private GeolocationPermissions.Callback geo;
 private String geoOrigin;
 private static final int PICK=20, LOCATION=21, GPS_LOCATION=22, GPS_NOTIFICATION=23, GPS_PREPARE_LOCATION=24, GPS_ENABLE_SETTINGS=25;
 private final GpsPreparation gpsPreparation=new GpsPreparation(this);
 private final GpsSettingsResolver gpsSettings=new GpsSettingsResolver(this,GPS_ENABLE_SETTINGS);
 private boolean preparePermissionPending=false;
 private String boundOwner=""; private boolean resumed=false; private PendingStart pendingStart;
 private static class PendingStart {final String id,owner,type;final JavaScriptReplyProxy reply;PendingStart(String i,String u,String t,JavaScriptReplyProxy r){id=i;owner=u;type=t;reply=r;}}
 static boolean trusted(Uri uri) {
  return uri!=null && "https".equals(uri.getScheme()) && HOST.equalsIgnoreCase(uri.getHost()) &&
   (uri.getPort()==-1||uri.getPort()==443) && uri.getUserInfo()==null;
 }
 static void insets(View root) {
  root.setOnApplyWindowInsetsListener((v,i)->{
   int l=i.getSystemWindowInsetLeft(), t=i.getSystemWindowInsetTop(), r=i.getSystemWindowInsetRight(), b=i.getSystemWindowInsetBottom();
   if(android.os.Build.VERSION.SDK_INT>=30){
    android.graphics.Insets a=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
    l=a.left;t=a.top;r=a.right;b=a.bottom;
   }
   v.setPadding(l,t,r,b);return i;
  }); root.requestApplyInsets();
 }
 @Override public void onCreate(Bundle b) {
  super.onCreate(b);
  getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
  getWindow().setStatusBarColor(Color.rgb(23,54,75));getWindow().setNavigationBarColor(Color.rgb(23,54,75));
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(23,54,75));setContentView(root);insets(root);
  WebView.setWebContentsDebuggingEnabled(false);
  web=new WebView(this);web.setBackgroundColor(Color.rgb(23,54,75));root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setGeolocationEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);
  CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap favicon){gpsPreparation.stop();gpsSettings.cancelCheck();super.onPageStarted(w,url,favicon);}
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request){
    if(!request.isForMainFrame())return false;
    Uri u=request.getUrl();if(trusted(u))return false;
    if("https".equals(u.getScheme())||"mailto".equals(u.getScheme())){
     try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
    }
    return true;
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(chooser!=null)chooser.onReceiveValue(null);chooser=cb;
    if(!trusted(Uri.parse(w.getUrl()==null?"":w.getUrl()))){chooser.onReceiveValue(null);chooser=null;return true;}
    try{startActivityForResult(params.createIntent(),PICK);}catch(Exception e){chooser.onReceiveValue(null);chooser=null;}return true;
   }
   @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback cb){
    if(!trusted(Uri.parse(origin))){cb.invoke(origin,false,false);return;}
    if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED ||
       checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED){cb.invoke(origin,true,false);return;}
    if(geo!=null)geo.invoke(geoOrigin,false,false);geo=cb;geoOrigin=origin;
    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},LOCATION);
   }
  });
  if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
   WebViewCompat.addWebMessageListener(web,"LhotaNativeGps",Collections.singleton("https://"+HOST),(view,message,origin,isMainFrame,reply)->{
    if(!isMainFrame||!trusted(origin)||!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;
    try{String data=message.getData();if(data!=null&&data.length()<=4096)handleGps(new JSONObject(data),reply);}catch(Exception ignored){}
   });
   WebViewCompat.addWebMessageListener(web,"LhotaGpxShare",Collections.singleton("https://"+HOST),(view,message,origin,isMainFrame,reply)->{
    if(!isMainFrame||!trusted(origin)||!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl()))||!resumed)return;
    try{String data=message.getData();if(data!=null&&data.length()<=4096){JSONObject p=new JSONObject(data);gpxHandoff.transfer(p.optString("url"),p.optString("name"),false,reply);}}catch(Exception ignored){}
   });
  }else Toast.makeText(this,"Aktualizuj Android System WebView pro nativní GPS.",Toast.LENGTH_LONG).show();
  web.setDownloadListener((url,agent,disposition,mime,length)->{
   if(!resumed||!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;
   Uri u=Uri.parse(url);if(trusted(u)&&"/api/routes/gpx".equals(u.getPath()))gpxHandoff.transfer(u.getQueryParameter("url"),u.getQueryParameter("download"),true,null);
  });
  if(b==null||web.restoreState(b)==null)web.loadUrl(HOME);
 }
 @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);web.saveState(b);}
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==GPS_ENABLE_SETTINGS){gpsSettings.complete();return;}
  if(request==PICK&&chooser!=null){chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));chooser=null;}
 }
 @Override public void onRequestPermissionsResult(int code,String[] p,int[] g){
  super.onRequestPermissionsResult(code,p,g);
  if(code==GPS_PREPARE_LOCATION){preparePermissionPending=false;return;}
  if(code==GPS_LOCATION||code==GPS_NOTIFICATION){continueStart();return;}
  if(code==LOCATION&&geo!=null){
   boolean allowed=checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
   geo.invoke(geoOrigin,allowed,false);geo=null;geoOrigin=null;
  }
 }
 private void response(JavaScriptReplyProxy reply,String id,JSONObject state,String error){
  try{JSONObject result=new JSONObject().put("id",id);if(error!=null)result.put("error",error);else result.put("state",state);reply.postMessage(result.toString());}catch(Exception ignored){}
 }
 private void handleGps(JSONObject req,JavaScriptReplyProxy reply)throws JSONException{
  String id=req.optString("id"),cmd=req.optString("command"),uid=req.optString("uid"),type=req.optString("type");
  if(id.length()>100||id.isEmpty())return;
  if("bind".equals(cmd)){
   if(!uid.isEmpty()&&!GpsService.validUid(uid)){response(reply,id,null,"Neplatný účet.");return;}
   if(pendingStart!=null&&!pendingStart.owner.equals(uid))cancelStart("Účet byl změněn.");
   if(!boundOwner.equals(uid)){gpsPreparation.stop();gpsSettings.cancelCheck();}
   GpsService.stopForOtherOwner(uid);boundOwner=uid;response(reply,id,new JSONObject(),null);return;
  }
  if(!GpsService.validUid(uid)||!uid.equals(boundOwner)||!GpsService.validType(type)){response(reply,id,null,"Přihlášení k měření není připravené.");return;}
  if("state".equals(cmd)||"track".equals(cmd)){response(reply,id,GpsService.snapshot(this,uid,type,"track".equals(cmd)).put("prepareSupported",true).put("startConfirmedSupported",true).put("prepareLocationSupported",true),null);return;}
  if("stopPrepare".equals(cmd)){gpsPreparation.stop();gpsSettings.cancelCheck();response(reply,id,GpsService.snapshot(this,uid,type).put("prepareSupported",true).put("startConfirmedSupported",true).put("prepareLocationSupported",true),null);return;}
  if("prepare".equals(cmd)||"preparePermission".equals(cmd)||"prepareEnableLocation".equals(cmd)){
   JSONObject state=GpsService.snapshot(this,uid,type).put("prepareSupported",true).put("startConfirmedSupported",true).put("prepareLocationSupported",true);
   if(!resumed||pendingStart!=null||!"idle".equals(state.optString("phase"))||state.optBoolean("busyOther")){
    gpsPreparation.stop();gpsSettings.cancelCheck();response(reply,id,state,null);return;
   }
   if("preparePermission".equals(cmd)&&!preparePermissionPending&&checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
    preparePermissionPending=true;
    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},GPS_PREPARE_LOCATION);
   }
   state=gpsPreparation.prepare(state,uid,type);
   if("prepareEnableLocation".equals(cmd)&&state.optBoolean("prepareNeedsLocation")&&!preparePermissionPending){
    gpsSettings.request(()->resumed&&uid.equals(boundOwner)&&pendingStart==null&&GpsService.current==null&&GpsService.launchingOwner.isEmpty()&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())));
   }
   response(reply,id,state.put("prepareLocationPending",gpsSettings.pending()),null);return;
  }
  if(GpsService.other(uid,type)){response(reply,id,null,"Jiné měření je rozpracované.");return;}
  if("start".equals(cmd)||"startConfirmed".equals(cmd)){
   if(!resumed||pendingStart!=null||GpsService.current!=null||!GpsService.launchingOwner.isEmpty()||GpsService.hasDraft(this,uid,type)){response(reply,id,null,"Nejdřív dokonči nebo zahoď předchozí měření.");return;}
   pendingStart=new PendingStart(id,uid,type,reply);
   gpsSettings.cancelCheck();
   // The current web UI starts measurement only from the explicit Start action.
   // Android's mandatory runtime permission prompts remain unchanged.
   if("startConfirmed".equals(cmd)){requestStartPermissions();return;}
   new AlertDialog.Builder(this).setTitle("Spustit měření GPS?").setMessage("Přesná poloha se při měření používá i při zamčeném displeji. Měření můžeš kdykoli ukončit v aplikaci nebo v oznámení.")
    .setNegativeButton("Zrušit",(d,w)->cancelStart("Měření nebylo spuštěno.")).setPositiveButton("Spustit",(d,w)->requestStartPermissions())
    .setOnCancelListener(d->cancelStart("Měření nebylo spuštěno.")).show();return;
  }
  if("discard".equals(cmd)){
   if(GpsService.current!=null||!GpsService.launchingOwner.isEmpty()){response(reply,id,null,"Nejdřív ukonči měření.");return;}
   GpsService.prefs(this,uid,type).edit().clear().commit();response(reply,id,GpsService.snapshot(this,uid,type),null);return;
  }
  if(!GpsService.PAUSE.equals(cmd)&&!GpsService.RESUME.equals(cmd)&&!GpsService.STOP.equals(cmd)){response(reply,id,null,"Neznámý příkaz.");return;}
  if(GpsService.current!=null)GpsService.current.command(cmd);
  response(reply,id,GpsService.snapshot(this,uid,type),null);
 }
 private void cancelStart(String error){PendingStart p=pendingStart;pendingStart=null;notificationRequested=false;if(p!=null)response(p.reply,p.id,null,error);}
 private void requestStartPermissions(){
  if(pendingStart==null)return;
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},GPS_LOCATION);return;}
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){notificationRequested=true;requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},GPS_NOTIFICATION);return;}
  beginGps();
 }
 private void continueStart(){
  if(pendingStart==null)return;
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){cancelStart("Povol přesnou polohu.");return;}
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
   // The location permission callback may be the first stage of the request.
   if(!notificationRequested){notificationRequested=true;requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},GPS_NOTIFICATION);return;}
   cancelStart("Povol oznámení pro bezpečné ukončení měření.");return;
  }
  beginGps();
 }
 private boolean notificationRequested=false;
 private void beginGps(){
  PendingStart p=pendingStart;if(p==null)return;
  pendingStart=null;notificationRequested=false;
  if(!boundOwner.equals(p.owner)){response(p.reply,p.id,null,"Účet byl změněn.");return;}
  try{
   LocationManager lm=getSystemService(LocationManager.class);
   if(lm==null||!lm.isProviderEnabled(LocationManager.GPS_PROVIDER)){response(p.reply,p.id,null,"Zapni GPS v telefonu.");return;}
   GpsService.launchingOwner=p.owner;GpsService.launchingType=p.type;
   startForegroundService(new Intent(this,GpsService.class).setAction(GpsService.START).putExtra("owner",p.owner).putExtra("type",p.type));
   gpsPreparation.stop();
   response(p.reply,p.id,GpsService.snapshot(this,p.owner,p.type),null);
  }catch(Exception e){GpsService.launchingOwner="";GpsService.launchingType="";response(p.reply,p.id,null,"GPS se nepodařilo spustit.");}
 }
 @Override protected void onResume(){super.onResume();resumed=true;}
 @Override protected void onPause(){resumed=false;gpsPreparation.stop();gpsSettings.cancelCheck();super.onPause();}
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onDestroy(){gpsPreparation.stop();gpsSettings.destroy();cancelStart("Spuštění měření přerušeno.");if(chooser!=null)chooser.onReceiveValue(null);if(geo!=null)geo.invoke(geoOrigin,false,false);web.destroy();super.onDestroy();}
}


