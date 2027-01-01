import {cloudinaryPublicIdFromUrl} from "./cloudinaryAdmin";
export type MediaReference={kind:string;label:string;path:string;field:string;active:boolean;protect:boolean;date?:string};
type Data=Record<string,unknown>;
const string=(v:unknown)=>typeof v==="string"?v:"";
const date=(v:unknown):string|undefined=>{
 try{const value=typeof v==="object"&&v!==null&&"toDate" in v? (v as {toDate:()=>Date}).toDate():new Date(typeof v==="string"||typeof v==="number"?v:NaN);return Number.isFinite(value.getTime())?value.toISOString():undefined;}catch{return undefined;}
};
export function buildMediaReferences(documents:{path:string;data:Data}[],legacyIds:ReadonlySet<string>=new Set()){
 const index=new Map<string,MediaReference[]>();
 const profiles=new Map<string,Data>();
 for(const doc of documents)if(/^publicProfiles\/[^/]+$/.test(doc.path))profiles.set(doc.path.split("/")[1],doc.data);
 const users=new Map<string,Data>();
 for(const doc of documents)if(/^users\/[^/]+$/.test(doc.path))users.set(doc.path.split("/")[1],doc.data);
 const person=(uid:string,fallback:unknown)=>string(profiles.get(uid)?.nickname)||string(users.get(uid)?.nickname)||string(fallback)||uid||"Neznámý uživatel";
 for(const {path,data} of documents){
  const [collection,id,sub]=path.split("/");
  const uid=string(data.uid)||string(data.userId)||id;
  const removed=data.deleted===true||data.deleting===true||!!data.deletedAt;
  const seen=new Set<string>();
  const add=(value:unknown,field:string,kind:string,label:string,active:boolean,protect:boolean,when?:string)=>{
   if(typeof value!=="string")return;
   const parsed=cloudinaryPublicIdFromUrl(value)||(/^http:\/\/res\.cloudinary\.com\//i.test(value)?cloudinaryPublicIdFromUrl(value.replace(/^http:/i,"https:")):null);
   let publicId=parsed||(value.startsWith("dolni-lhota/users/")||legacyIds.has(value)?value:null);
   // Versionless transformed (or other unusual) Cloudinary paths may retain
   // path segments. Conservatively protect a known legacy root matching the suffix.
   if(parsed&&!parsed.startsWith("dolni-lhota/users/")&&!legacyIds.has(parsed)){
    const parts=parsed.split("/");
    const root=parts.pop()||"";
    if(legacyIds.has(root)&&parts.length)publicId=root;
   }
   if(!publicId||(!publicId.startsWith("dolni-lhota/users/")&&!legacyIds.has(publicId)))return;
   const key=publicId+"|"+field;
   if(seen.has(key))return;seen.add(key);
   const item:MediaReference={kind,label,path,field,active,protect,...(when?{date:when}:{})};
   const refs=index.get(publicId)||[];refs.push(item);index.set(publicId,refs);
  };
  const walk=(value:unknown,field:string,kind:string,label:string,active:boolean,protect:boolean,when?:string):void=>{
   if(typeof value==="string")add(value,field,kind,label,active,protect,when);
   else if(Array.isArray(value))value.forEach((v,i)=>walk(v,field+"."+i,kind,label,active,protect,when));
   else if(value&&typeof value==="object"&&Object.getPrototypeOf(value)===Object.prototype)Object.entries(value).forEach(([k,v])=>walk(v,field?field+"."+k:k,kind,label,active,protect,when));
  };
  const when=date(data.timestamp??data.createdAt);
  const title=person(uid,data.nickname);
  if(!sub&&(collection==="users"||collection==="publicProfiles")){
   // Both profile documents are read by the application; preserve inconsistent values.
   add(data.avatarUrl,"avatarUrl","Profilová fotografie",person(id,data.nickname),!removed,!removed);
  }else if(!sub&&collection==="runs"){
   const label=title+" · "+(string(data.type)||string(data.activityType)||"Aktivita");
   const images=Array.isArray(data.imageUrls)&&data.imageUrls.length?data.imageUrls:null;
   if(images)walk(images,"imageUrls","Fotografie aktivity",label,!removed,!removed,when);
   else add(data.imageUrl,"imageUrl","Fotografie aktivity",label,!removed,!removed,when);
  }else if(!sub&&(collection==="teams"||collection==="challenges")){
   add(data.avatarUrl,"avatarUrl",collection==="teams"?"Avatar týmu":"Avatar výzvy",string(data.name)||id,!removed,!removed);
  }
  // Old IDs, embedded profile snapshots and queue entries are diagnostic evidence,
  // not proof of active display. Unknown historical references remain protected
  // from manual destruction until their consumers are audited.
  for(const [field,value] of Object.entries(data)){
   const queue=collection==="photoCleanup"||collection==="mediaRetirement"||collection==="mediaUploads";
   const knownMetadata=(!sub&&["users","publicProfiles","teams","challenges"].includes(collection)&&field==="avatarPublicId")||(!sub&&collection==="runs"&&["imagePublicIds","imageUrl"].includes(field));
   const kind=queue?"Evidence úklidu":knownMetadata?"Starý identifikátor":"Historický nebo jiný odkaz";
   walk(value,field,kind,title,false,!queue,when);
  }
 }
 return index;
}
export function classifyMedia(references:MediaReference[],createdAt:string,registered:boolean,_now=Date.now()){
 const active=references.some(r=>r.active);
 const protectedReference=references.some(r=>r.protect);
 const eligible=Number.isFinite(Date.parse(createdAt));
 return {status:active?"referenced":protectedReference?"historical":"review",canDelete:!active&&!protectedReference&&eligible,deleteReason:active?"Fotografie se používá.":protectedReference?"Zůstává historický nebo neověřený odkaz.":!eligible?"Datum nahrání nebylo ověřeno.":registered?"Evidovaný soubor · lze odstranit ručně.":null};
}

