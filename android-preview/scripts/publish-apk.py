"""Publish a verified, versioned APK and update the public manifest last."""
import argparse, hashlib, json, pathlib, re, subprocess, tempfile
p=argparse.ArgumentParser()
p.add_argument("apk",type=pathlib.Path)
p.add_argument("--version",required=True)
p.add_argument("--code",required=True,type=int)
p.add_argument("--stable",action="store_true")
p.add_argument("--signer")
a=p.parse_args()
if a.stable and not re.fullmatch(r"[a-f0-9]{64}",a.signer or ""): raise ValueError("Missing or invalid signer fingerprint")
assert a.apk.is_file() and a.apk.stat().st_size>0
assert re.fullmatch(r"\d+\.\d+\.\d+[-.a-zA-Z0-9]*",a.version)
assert re.fullmatch(r"Dolni-Lhota-v-pohybu-[a-zA-Z0-9.-]+\.apk",a.apk.name)
TAG="android-test"
def gh(*args,check=True):
 return subprocess.run(["gh",*args],check=check,capture_output=True,text=True)
if gh("release","view",TAG,check=False).returncode:
 gh("release","create",TAG,"--target","experiment/android-apk-20261213","--title","Dolní Lhota v pohybu – Android","--prerelease","--notes","Nejnovější testovací Android APK. Aktualizace se zveřejňují automaticky po úspěšném sestavení.")
with tempfile.TemporaryDirectory() as tmp:
 old=pathlib.Path(tmp)/"latest.json"
 res=gh("release","download",TAG,"--pattern","latest.json","--dir",tmp,check=False)
 if res.returncode==0 and old.is_file():
  previous=json.loads(old.read_text())
  if previous.get("stableSigning") and (not a.stable or previous.get("signerSha256")!=a.signer):
   raise ValueError("Refusing to replace an APK signed with a different stable certificate")
  if int(previous.get("versionCode",0))>=a.code:
   print("Current published version is already at least this new; skipping.")
   raise SystemExit(0)
 data={"version":a.version,"versionCode":a.code,"file":a.apk.name,"bytes":a.apk.stat().st_size,
       "sha256":hashlib.sha256(a.apk.read_bytes()).hexdigest(),"stableSigning":a.stable,"signerSha256":a.signer}
 old.write_text(json.dumps(data,ensure_ascii=False)+"\n")
 gh("release","upload",TAG,str(a.apk),"--clobber")
 gh("release","upload",TAG,str(old),"--clobber")
 print(f"Published {a.version} ({a.code}), {data['bytes']} bytes.")
