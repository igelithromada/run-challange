export const FEEDBACK_KINDS = [
 {value:"bug",label:"Nahlásit problém",adminLabel:"Problém",field:"Popis problému",placeholder:"Co se nepovedlo a za jakých okolností?"},
 {value:"idea",label:"Navrhnout zlepšení",adminLabel:"Návrh",field:"Návrh na zlepšení",placeholder:"Co by ti v aplikaci pomohlo?"},
 {value:"praise",label:"Pochválit aplikaci",adminLabel:"Pochvala",field:"Co se ti líbí?",placeholder:"Co ti vyhovuje nebo ti udělalo radost?"},
 {value:"contact",label:"Kontaktovat správce",adminLabel:"Dotaz / kontakt",field:"Zpráva pro správce",placeholder:"S čím se na nás obracíš?"}
] as const;
export type FeedbackKind=typeof FEEDBACK_KINDS[number]["value"];
export function isFeedbackKind(value:unknown):value is FeedbackKind {
 return FEEDBACK_KINDS.some(kind=>kind.value===value);
}
export function feedbackMessage(value:unknown):string|null {
 if(typeof value!=="string")return null;
 const message=value.trim();
 return message.length>0&&message.length<=500?message:null;
}
