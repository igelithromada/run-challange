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

public class MainActivity extends Activity {
 static final String HOST="run-challange.vercel.app";
 static final String HOME="https://"+HOST+"/";
 private WebView web;
 private ValueCallback<Uri[]> chooser;
 private GeolocationPermissions.Callback geo;
 private String geoOrigin;
 private static final int PICK=20, LOCATION=21;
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
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(23,54,75));setContentView(root);insets(root);
  Button test=new Button(this);test.setText("GPS test – nativní měření");test.setAllCaps(false);
  test.setOnClickListener(v->startActivity(new Intent(this,GpsActivity.class)));root.addView(test,new LinearLayout.LayoutParams(-1,-2));
  web=new WebView(this);root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setGeolocationEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);
  CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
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
  if(b==null||web.restoreState(b)==null)web.loadUrl(HOME);
 }
 @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);web.saveState(b);}
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==PICK&&chooser!=null){chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));chooser=null;}
 }
 @Override public void onRequestPermissionsResult(int code,String[] p,int[] g){
  super.onRequestPermissionsResult(code,p,g);if(code==LOCATION&&geo!=null){
   boolean allowed=checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
   geo.invoke(geoOrigin,allowed,false);geo=null;geoOrigin=null;
  }
 }
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onDestroy(){if(chooser!=null)chooser.onReceiveValue(null);if(geo!=null)geo.invoke(geoOrigin,false,false);web.destroy();super.onDestroy();}
}
