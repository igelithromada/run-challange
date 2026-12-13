package cz.dolnilhota.pohybu.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.widget.*;
import java.util.Locale;

public class GpsActivity extends Activity {
 private TextView metrics;
 private Button start,stop;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final Runnable refresh=new Runnable(){public void run(){update();handler.postDelayed(this,1000);}};
 private TextView text(String value,int size){TextView v=new TextView(this);v.setText(value);v.setTextSize(size);v.setTextColor(Color.WHITE);v.setPadding(12,10,12,10);return v;}
 private Button button(String label,Runnable task){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->task.run());return b;}
 @Override public void onCreate(Bundle state){
  super.onCreate(state);ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(Color.rgb(23,54,75));setContentView(scroll);MainActivity.insets(scroll);
  LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(20,18,20,20);scroll.addView(col);
  col.addView(button("← Zpět do aplikace",()->finish()));
  col.addView(text("Test nativního GPS",24));
  col.addView(text("Toto je samostatný test. Spusť měření venku, počkej na signál, zamkni displej a projdi se. Poloha se neodesílá na server. Výsledky se neukládají do komunitních aktivit.",16));
  metrics=text("",19);col.addView(metrics);
  start=button("Spustit měření",()->requestStart());col.addView(start);
  stop=button("Ukončit měření",()->{if(GpsService.running)startService(new Intent(this,GpsService.class).setAction(GpsService.STOP));});col.addView(stop);
  col.addView(text("Měření lze ukončit také v oznámení. Po dvou hodinách se zastaví automaticky. Test zobrazuje souhrn, nikoli mapu trasy.",14));
 }
 private void requestStart(){
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},30);return;}
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},31);return;}
  begin();
 }
 private void begin(){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){Toast.makeText(this,"Povol přesnou polohu.",Toast.LENGTH_LONG).show();return;}try{startForegroundService(new Intent(this,GpsService.class));}catch(Exception e){Toast.makeText(this,"Měření nelze spustit.",Toast.LENGTH_LONG).show();}}
 @Override public void onRequestPermissionsResult(int code,String[] p,int[] g){super.onRequestPermissionsResult(code,p,g);if(code==30){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)requestStart();else Toast.makeText(this,"Pro test povol přesnou polohu.",Toast.LENGTH_LONG).show();}if(code==31){if(checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)begin();else Toast.makeText(this,"Pro tento test povol oznámení, aby šlo měření kdykoli zastavit.",Toast.LENGTH_LONG).show();}}
 private void update(){
  SharedPreferences p=getSharedPreferences(GpsService.PREF,MODE_PRIVATE);boolean live=GpsService.running;
  String status=p.getString("status","Připraveno");if(!live&&p.getBoolean("active",false))status="Měření přerušeno systémem";
  long seconds=p.getLong("seconds",0),age=p.getLong("lastAge",-1);
  metrics.setText(String.format(new Locale("cs","CZ"),"%s\n\nČas: %02d:%02d:%02d\nVzdálenost: %.3f km\nGPS vzorky: %d\nPřijaté vzorky: %d\nPřesnost: %s\nNejdelší mezera: %d s\nPoslední vzorek: %s",status,seconds/3600,(seconds/60)%60,seconds%60,p.getFloat("meters",0)/1000f,p.getInt("fixes",0),p.getInt("accepted",0),p.getInt("fixes",0)==0?"–":String.format(Locale.ROOT,"%.0f m",p.getFloat("accuracy",0)),p.getLong("maxGap",0),age<0?"–":age+" s"));
  start.setEnabled(!live);stop.setEnabled(live);
 }
 @Override protected void onResume(){super.onResume();handler.post(refresh);}
 @Override protected void onPause(){handler.removeCallbacksAndMessages(null);super.onPause();}
}
