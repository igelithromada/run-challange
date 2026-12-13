// Restore only the list that the same signed-in user opened a detail from.
// Session storage avoids network reads and does not persist across browser sessions.
type ListName = "teams" | "challenges";
const key = (list:ListName,uid:string) => "dolni-lhota-list-return-v1:"+list+":"+uid;
export function rememberListReturn(list:ListName,uid:string,value:Record<string,unknown>) {
  try { sessionStorage.setItem(key(list,uid), JSON.stringify({savedAt:Date.now(),value})); } catch {}
}
export function consumeListReturn(list:ListName,uid:string):Record<string,unknown>|null {
  try {
    const name=key(list,uid),raw=sessionStorage.getItem(name);
    sessionStorage.removeItem(name);
    if(!raw)return null;
    const saved=JSON.parse(raw);
    if(typeof saved?.savedAt!=="number"||Date.now()-saved.savedAt>3600000||!saved.value||typeof saved.value!=="object"||Array.isArray(saved.value))return null;
    return saved.value;
  }catch{return null;}
}
