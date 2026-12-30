import {PRIVACY_CONTACT_EMAIL} from "./privacyContact";

// Keep public invitations and the registration screen on the same contact route.
// The operator still decides who receives a code; no code is exposed or sent automatically.
export const REGISTRATION_CONTACT_HREF = `mailto:${PRIVACY_CONTACT_EMAIL}?subject=${encodeURIComponent("Dolní Lhota v pohybu – registrační kód")}`;
