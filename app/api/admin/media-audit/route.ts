import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {listApplicationAssets,cloudinaryPublicIdFromUrl} from "../../../lib/cloudinaryAdmin";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const cursor=new URL(request.url).searchParams.get("cursor")||"";
  if(cursor.length>2048)return Response.json({error:"Neplatná stránka inventury."},{status:400,headers});
  const inventory=await listApplicationAssets(cursor||undefined);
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
  const cutoff=Date.now()-30*86400000;
  const assets=inventory.assets.map((asset:{publicId:string;createdAt:string;bytes:number})=>({...asset,status:references.has(asset.publicId)?"referenced":Date.parse(asset.createdAt)<cutoff?"review":"recent_or_unknown"}));
  return Response.json({assets,nextCursor:inventory.nextCursor,readOnly:true,notice:"Kandidáti k ruční kontrole, nikoli potvrzené osiřelé soubory. Kontrola nezahrnuje lokální koncepty ani všechny historické podkolekce."},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Inventuru se nepodařilo dokončit."},{status:auth?.status??500,headers});}
}
