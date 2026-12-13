// When either published text changes, update its identifier before release.
export const TERMS_VERSION="2026-12-13-draft-2";
export const PRIVACY_VERSION="2026-12-13-draft-2";
export function validLegalAcceptance(value:unknown):boolean{
 if(!value||typeof value!=="object")return false;
 const a=value as Record<string,unknown>;
 return a.termsAccepted===true&&a.privacyAcknowledged===true&&a.termsVersion===TERMS_VERSION&&a.privacyVersion===PRIVACY_VERSION;
}
