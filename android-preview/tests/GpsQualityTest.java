package cz.dolnilhota.pohybu.preview;

public class GpsQualityTest {
 static GpsTrackFilter.Decision fix(GpsTrackFilter filter,double x,int t,double accuracy,double speed){
  return filter.observe(new GpsTrackFilter.Fix(49.8+x/111194.9266,18.1,accuracy,100000+t*1000L,speed));
 }
 static void check(boolean ok){if(!ok)throw new AssertionError("GPS quality regression");}
 static void ready(GpsTrackFilter f){check(fix(f,0,0,4,0).kind.equals("waiting"));check(fix(f,0,1,4,0).kind.equals("waiting"));check(fix(f,0,2,4,0).kind.equals("anchor"));}
 public static void main(String[] args){
  GpsTrackFilter f=new GpsTrackFilter();
  check(fix(f,25,0,20,0).kind.equals("waiting"));check(fix(f,15,1,16,0).kind.equals("waiting"));
  check(fix(f,9,2,10,0).kind.equals("waiting"));check(fix(f,5,3,8,0).kind.equals("waiting"));
  check(fix(f,2,4,8,0).kind.equals("anchor"));check(fix(f,0,5,4,0).kind.equals("refine"));
  for(int i=6;i<40;i++)check(fix(f,new int[]{0,3,-2,2,-3}[i%5],i,4,0).meters==0);
  f.reset();
  for(int i=0;i<20;i++)check(fix(f,0,i,14,Double.NaN).kind.equals("waiting"));
  check(fix(f,0,20,14,0).kind.equals("waiting"));check(fix(f,0,21,14,0).kind.equals("waiting"));check(fix(f,0,21,14,0).kind.equals("ignored"));check(fix(f,0,22,14,0).kind.equals("anchor"));
  check(fix(f,40,23,30,0).kind.equals("poor"));
  f.reset();ready(f);
  for(int i=3;i<60;i++){GpsTrackFilter.Decision d=fix(f,i%3-1,i,4,Double.NaN);check(d.meters==0&&!d.gap);}
  check(fix(f,20,60,4,Double.NaN).meters==0);check(fix(f,0,61,4,Double.NaN).meters==0);
  for(double speed:new double[]{1.2,3}){
   f.reset();ready(f);double total=0;
   for(int i=3;i<=102;i++)total+=fix(f,(i-2)*speed,i,4,speed).meters;
   check(total>=100*speed-9&&total<=100*speed+1);
  }
  f.reset();ready(f);GpsTrackFilter.Decision gap=fix(f,100,20,4,0);check(gap.gap&&gap.meters==0);
  check(fix(f,100,21,4,0).kind.equals("waiting"));check(fix(f,100,22,4,0).kind.equals("anchor"));
  System.out.println("GPS quality checks passed");
 }
}
