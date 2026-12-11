import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {listApplicationAssets,cloudinaryPublicIdFromUrl,deleteCloudinaryImages} from "../../../lib/cloudinaryAdmin";
import {createHash} from "node:crypto";
import type {Firestore} from "firebase-admin/firestore";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const cursor=new URL(request.url).searchParams.get("cursor")||"";
  if(cursor.length>2048)return Response.json({error:"Neplatná stránka inventury."},{status:400,headers});
  const inventory=await listApplicationAssets(cursor||undefined);
  const references=await findReferences(adminDb);
  const cutoff=Date.now()-30*86400000;
  const assets=inventory.assets.map((asset:{publicId:string;createdAt:string;bytes:number})=>({...asset,status:references.has(asset.publicId)?"referenced":Date.parse(asset.createdAt)<cutoff?"review":"recent_or_unknown"}));
  return Response.json({assets,nextCursor:inventory.nextCursor,readOnly:false,notice:"Kandidáti k ruční kontrole, nikoli potvrzené osiřelé soubory. Kontrola nezahrnuje lokální koncepty ani všechny historické podkolekce."},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Inventuru se nepodařilo dokončit."},{status:auth?.status??500,headers});}
}

async function findReferences(adminDb:Firestore){
 const references=new Set<string>();
  const collect=(value:unknown)=>{
    if(typeof value==="string"){
      const id=cloudinaryPublicIdFromUrl(value);
      if(id)references.add(id);
      if(value.startsWith("dolni-lhota/users/"))references.add(value);
    }else if(Array.isArray(value))value.forEach(collect);
    else if(value&&typeof value==="object"&&Object.getPrototypeOf(value)===Object.prototype)Object.values(value).forEach(collect);
  };
  // Explicitly conservative: retain references even in historical/deleted documents.
  const collections=["users","publicProfiles","runs","teams","challenges","communityChat","photoCleanup","communityEvents","notifications"];
  for(const name of collections){
    const snapshot=await adminDb.collection(name).get();
    for(const doc of snapshot.docs)collect(doc.data());
  }

 return references;
}

// Deliberate, single-file deletion of older legacy candidates only. Never delete
// a managed upload, a currently referenced file, or an arbitrary external asset.
export async function DELETE(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const body=await request.json().catch(()=>null);
  const publicId=typeof body?.publicId==="string"?body.publicId:"";
  if(body?.confirmed!==true||!/^dolni-lhota\/users\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(publicId)||publicId.length>255)return Response.json({error:"Neplatná fotografie nebo chybějící potvrzení."},{status:400,headers});
  const registry=await adminDb.collection("mediaUploads").doc(createHash("sha256").update(publicId).digest("hex")).get();
  if(registry.exists)return Response.json({error:"Evidovaný obrázek spravuje automatický úklid."},{status:409,headers});
  let cursor:string|undefined, found:{createdAt:string}|undefined;
  // Recheck existence and age independently of the client snapshot. Bound provider calls.
  for(let page=0;page<10;page++){
   const inventory=await listApplicationAssets(cursor);
   found=inventory.assets.find((a:{publicId:string;createdAt:string})=>a.publicId===publicId);
   if(found||!inventory.nextCursor)break;
   cursor=inventory.nextCursor;
  }
  if(!found||!(Date.parse(found.createdAt)<Date.now()-30*86400000))return Response.json({error:"Soubor nebyl potvrzen jako starší kandidát."},{status:409,headers});
  if((await findReferences(adminDb)).has(publicId))return Response.json({error:"Fotografie má stále odkaz v databázi."},{status:409,headers});
  const result=await deleteCloudinaryImages([publicId]);
  if(result.failed.length)return Response.json({error:"Cloudinary odstranění nepotvrdil."},{status:502,headers});
  return Response.json({ok:true},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Fotografii se nepodařilo odstranit."},{status:auth?.status??500,headers});}
}
