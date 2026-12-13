package cz.dolnilhota.pohybu.preview;
import android.content.*;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.*;
import java.net.*;
import java.util.UUID;
import org.json.JSONObject;

final class GpxHandoff {
 private static final String MIME="application/gpx+xml";
 private static final long LIMIT=15L*1024*1024;
 private final MainActivity activity;
 private boolean busy;
 GpxHandoff(MainActivity a){activity=a;}
 private void reply(JavaScriptReplyProxy proxy,String error){
  busy=false;
  if(proxy!=null){try{JSONObject json=new JSONObject();if(error!=null)json.put("error",error);else json.put("ok",true);proxy.postMessage(json.toString());}catch(Exception ignored){}}
  else Toast.makeText(activity,error==null?"GPX uloženo do Stažených souborů.":error,Toast.LENGTH_LONG).show();
 }
 void transfer(String source,String name,boolean download,JavaScriptReplyProxy proxy){
  if(busy){if(proxy!=null)try{proxy.postMessage("{\"error\":\"Jiná trasa se právě připravuje.\"}");}catch(Exception ignored){}return;}
  if(source==null||source.length()>3000||name==null||!name.matches("[A-Za-z0-9_-]{1,80}\\.gpx")){reply(proxy,"Neplatný GPX soubor.");return;}
  Uri original=Uri.parse(source);
  if(!"https".equals(original.getScheme())||original.getUserInfo()!=null||!("sarops.info".equals(original.getHost())||"res.cloudinary.com".equals(original.getHost()))){reply(proxy,"Nepovolený zdroj GPX.");return;}
  busy=true;
  new Thread(()->{
   File file=null;
   try{
    File root=new File(activity.getCacheDir(),"gpx");root.mkdirs();
    File[] old=root.listFiles();if(old!=null)for(File dir:old)if(dir.isDirectory()&&System.currentTimeMillis()-dir.lastModified()>86400000L){File[] children=dir.listFiles();if(children!=null)for(File child:children)child.delete();dir.delete();}
    File folder=new File(root,UUID.randomUUID().toString());if(!folder.mkdirs())throw new IOException();
    file=new File(folder,name);
    Uri endpoint=Uri.parse(MainActivity.HOME+"api/routes/gpx").buildUpon().appendQueryParameter("url",source).appendQueryParameter("download",name).build();
    HttpURLConnection conn=(HttpURLConnection)new URL(endpoint.toString()).openConnection();
    try{
     conn.setConnectTimeout(12000);conn.setReadTimeout(20000);conn.setInstanceFollowRedirects(false);
     if(conn.getResponseCode()!=200||conn.getContentLengthLong()>LIMIT||conn.getContentType()==null||!conn.getContentType().startsWith(MIME))throw new IOException();
     try(InputStream in=conn.getInputStream();OutputStream out=new FileOutputStream(file)){copy(in,out);}
    }finally{conn.disconnect();}
    if(file.length()==0)throw new IOException();
    if(download){saveDownload(file,name);activity.runOnUiThread(()->reply(proxy,null));}
    else {final File ready=file;activity.runOnUiThread(()->{try{
      if(activity.isFinishing()||activity.isDestroyed())throw new IOException();
      Uri uri=FileProvider.getUriForFile(activity,activity.getPackageName()+".gpx",ready);
      Intent send=new Intent(Intent.ACTION_SEND).setType(MIME).putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      send.setClipData(ClipData.newRawUri(name,uri));
      Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);view.setClipData(ClipData.newRawUri(name,uri));
      boolean canSend=send.resolveActivity(activity.getPackageManager())!=null;
      boolean canView=view.resolveActivity(activity.getPackageManager())!=null;
      if(!canSend&&!canView){reply(proxy,"V telefonu není aplikace pro GPX. Použij Stažení GPX.");return;}
      Intent chooser=Intent.createChooser(canView?view:send,"Otevřít trasu v aplikaci");
      if(canView&&canSend)chooser.putExtra(Intent.EXTRA_ALTERNATE_INTENTS,new Intent[]{send});
      activity.startActivity(chooser);reply(proxy,null);
     }catch(Exception e){reply(proxy,"GPX nelze otevřít. Použij Stažení GPX.");}});}
   }catch(Exception e){if(file!=null)file.delete();activity.runOnUiThread(()->reply(proxy,"GPX se nepodařilo připravit. Zkus to znovu."));}
  }).start();
 }
 private static void copy(InputStream in,OutputStream out)throws IOException{
  byte[] buffer=new byte[16384];long total=0;int n;while((n=in.read(buffer))!=-1){total+=n;if(total>LIMIT)throw new IOException();out.write(buffer,0,n);}
 }
 private void saveDownload(File file,String name)throws IOException{
  ContentResolver cr=activity.getContentResolver();ContentValues v=new ContentValues();
  v.put(MediaStore.Downloads.DISPLAY_NAME,name);v.put(MediaStore.Downloads.MIME_TYPE,MIME);v.put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS);v.put(MediaStore.Downloads.IS_PENDING,1);
  Uri item=cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);if(item==null)throw new IOException();
  try{try(InputStream in=new FileInputStream(file);OutputStream out=cr.openOutputStream(item)){if(out==null)throw new IOException();copy(in,out);}v.clear();v.put(MediaStore.Downloads.IS_PENDING,0);cr.update(item,v,null,null);}
  catch(Exception e){cr.delete(item,null,null);throw new IOException(e);}
 }
}
