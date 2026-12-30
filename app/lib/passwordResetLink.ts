export const RESET_ORIGIN="https://dolnilhotavpohybu.cz";
export const RESET_PATH="/obnoveni-hesla";

export function resetCodeFromFragment(fragment:string):string|null{
 const code=new URLSearchParams(fragment.replace(/^#/,"")).get("code");
 return code&&/^[A-Za-z0-9_-]{10,512}$/.test(code)?code:null;
}

