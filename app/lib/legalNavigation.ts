export type LegalOrigin="profile"|"about"|"login";
export function isLegalOrigin(value:unknown):value is LegalOrigin{return value==="profile"||value==="about"||value==="login";}
export function legalHref(document:"privacy"|"terms",from?:unknown):string{return "/"+document+(isLegalOrigin(from)?"?from="+from:"");}
export function legalReturn(from:unknown):{href:string;label:string}{
 if(from==="profile")return {href:"/profile",label:"Zpět na můj účet"};
 if(from==="about")return {href:"/about",label:"Zpět k projektu"};
 if(from==="login")return {href:"/login",label:"Zpět k přihlášení"};
 return {href:"/",label:"Zpět do aplikace"};
}
