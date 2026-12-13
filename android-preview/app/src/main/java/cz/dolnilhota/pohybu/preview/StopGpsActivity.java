package cz.dolnilhota.pohybu.preview;
import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
public class StopGpsActivity extends Activity {
 @Override protected void onCreate(Bundle b){
  super.onCreate(b);
  final String session=getIntent().getStringExtra("session");
  if(GpsService.current==null||!GpsService.current.matchesSession(session)){finish();return;}
  new AlertDialog.Builder(this).setTitle("Ukončit měření")
    .setMessage("Opravdu chceš ukončit měření GPS? Naměřené údaje zůstanou k dispozici.")
    .setNegativeButton("Zrušit",(d,w)->finish())
    .setPositiveButton("Ukončit měření",(d,w)->{GpsService service=GpsService.current;if(service!=null&&service.matchesSession(session))service.command(GpsService.STOP);finish();})
    .setOnCancelListener(d->finish()).show();
 }
}
