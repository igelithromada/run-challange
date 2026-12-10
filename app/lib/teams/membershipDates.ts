import {parseActivityDate} from "../runData";
type Membership={joinedAt?:unknown;leaveAt?:unknown;leftAt?:unknown;active?:boolean};
export function memberAt(rows:Membership[],date:Date):boolean{
 const at=date.getTime();
 return rows.some(row=>{const start=parseActivityDate(row.joinedAt)?.getTime();const end=parseActivityDate(row.leaveAt??row.leftAt)?.getTime();return start!==undefined&&start<=at&&(end!==undefined?at<end:row.active===true);});
}
