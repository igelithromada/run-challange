import { NextResponse } from "next/server";
import { requireUser, authErrorResponse } from "../../lib/apiAuth";
import { readPointScore } from "../../lib/pointLedgerServer";
const headers = {"Cache-Control":"private, no-store"};
export async function GET(request: Request) {
  try {
    const {adminDb} = await requireUser(request);
    const params = new URL(request.url).searchParams;
    const uid = params.get("uid") || "";
    const ids = params.getAll("id");
    if (!uid || uid.length > 128 || uid.includes("/") || ids.length > 30 || ids.some(id => !id || id.length > 1500 || id.includes("/"))) return NextResponse.json({error:"Neplatný požadavek."},{status:400,headers});
    const score = await readPointScore(adminDb,uid,ids);
    return NextResponse.json({score:score ? {...score,records:[...score.records]} : null},{headers});
  } catch(error) {
    const auth = authErrorResponse(error);
    if (!auth) console.error("Souhrn bodů:",error);
    return NextResponse.json({error:auth?.message || "Body se nepodařilo načíst."},{status:auth?.status || 500,headers});
  }
}
