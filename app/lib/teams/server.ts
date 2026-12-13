import type { Firestore, QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";

/** Read exact membership documents: no collection-group index is required. */
export async function getActiveTeamMemberships(db: Firestore, uid: string, teamDocs?: QueryDocumentSnapshot[], transaction?: Transaction) {
  const teams = teamDocs ?? (await (transaction ? transaction.get(db.collection("teams")) : db.collection("teams").get())).docs;
  const memberships = await Promise.all(teams.filter(team => !team.data().deleting).map(async team => {
    const ref = team.ref.collection("members").doc(uid);
    const member = await (transaction ? transaction.get(ref) : ref.get());
    return member.exists && member.data()?.active === true ? team.id : null;
  }));
  return memberships.filter((id): id is string => id !== null);
}
