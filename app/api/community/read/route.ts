import { readIndividualResults } from "../../../lib/resultsLedgerServer";
import { pragueMidnight } from "../../../lib/calendarDates";
import { activityMetrics } from "../../../lib/activityMetrics";
import { ACTIVITY_TYPES, recordActivityType } from "../../../lib/activity";
import { parseActivityDate } from "../../../lib/runData";
import { teamDay } from "../../../lib/teams/standings";
import { NextResponse } from "next/server";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { getActiveTeamMemberships } from "../../../lib/teams/server";
import { isActivityType, isValidDateOnly } from "../../../lib/validation";
import type { ChallengeData, ChallengeList } from "../../../types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { decoded, adminDb } = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const resource = String(body.resource || "");
    const id = typeof body.id === "string" ? body.id : "";
    const collectionName = resource.startsWith("team") ? "teams" : "challenges";
    const snapshotData = (snap: { id: string; data(): unknown }) => ({ ...(snap.data() as Record<string, unknown>), id: snap.id });
    const reply = (data: unknown) => NextResponse.json({ data }, { headers: { "Cache-Control": "private, no-store" } });
    if (resource === "teamMemberships") return reply(await getActiveTeamMemberships(adminDb, decoded.uid));
    if (resource === "individualResults") {
      const {from="",to=""}=body.filters??{};
      if(typeof from!=="string"||typeof to!=="string"||(from&&!isValidDateOnly(from))||(to&&!isValidDateOnly(to))||(from&&to&&from>to))return NextResponse.json({error:"Neplatný filtr."},{status:400});
      return reply(await readIndividualResults(adminDb,from,to));
    }
    if (resource === "teamResults") {
      const { activityType, from = "", to = "" } = body.filters ?? {};
      if ((activityType !== "all" && !isActivityType(activityType)) || (from && !isValidDateOnly(from)) || (to && !isValidDateOnly(to)) || (from && to && from > to)) return NextResponse.json({error:"Neplatný filtr."},{status:400});
      const now = new Date();
      if (id && (id.includes("/") || id === "." || id === "..")) return NextResponse.json({error:"Neplatný tým."},{status:400});
      const directory = id ? null : await adminDb.collection("teams").select("name","avatarUrl","deleting").get();
      const teams = (id ? [await adminDb.collection("teams").doc(id).get()] : directory!.docs).filter(doc => doc.exists && !doc.data()?.deleting);
      const joinedIds = directory ? await getActiveTeamMemberships(adminDb, decoded.uid, directory.docs) : [];
      const results = await Promise.all(teams.map(async team => {
        let query = team.ref.collection("activityContributions").select("timestamp","type","activityType","km","repetitions","minutes","userId");
        // Exact Czech calendar boundaries, including daylight saving changes.
        if (from) query = query.where("timestamp", ">=", pragueMidnight(from));
        if (to) query = query.where("timestamp", "<", pragueMidnight(to,true));
        const contributions = await query.get();
        const runs = contributions.docs.map(doc => doc.data()).filter(run => {
          const date = parseActivityDate(run.timestamp);
          if (!date || +date > +now) return false;
          const day = teamDay(date);
          return (!from || day >= from) && (!to || day <= to);
        }).map(run => ({userId:run.userId,type:run.type,activityType:run.activityType,km:run.km,repetitions:run.repetitions,minuty:run.minutes}));
        const sports = new Map<string, typeof runs>();
        for (const run of runs) { const sport = recordActivityType(run); const group = sports.get(sport); if (group) group.push(run); else sports.set(sport,[run]); }
        const summarize = (sport: string) => {
          const selected = sports.get(sport) || [];
          const totals = {uid:team.id,name:String(team.data()?.name || "Tým"),avatarUrl:String(team.data()?.avatarUrl || ""),rank:0,...activityMetrics(selected)};
          if (!id) return totals;
          const groups = new Map<string, typeof selected>();
          for (const run of selected) {
            if (typeof run.userId !== "string" || !run.userId) continue;
            const group = groups.get(run.userId) || [];
            group.push(run);
            groups.set(run.userId,group);
          }
          return {...totals, memberResults:Array.from(groups, ([uid,items])=>({uid,...activityMetrics(items)}))};
        };
        return (activityType === "all" ? ACTIVITY_TYPES : [activityType]).map(summarize);
      }));
      if (activityType === "all") return reply({bySport:Object.fromEntries(ACTIVITY_TYPES.map((sport,index)=>[sport,results.map(team=>team[index])])),joinedIds});
      return reply({results:results.map(team=>team[0]),joinedIds});
    }
    if (resource === "teamDirectory") {
      const snapshot = await adminDb.collection("teams").get();
      const teams = snapshot.docs.filter(doc => !doc.data().deleting);
      const joinedIds = await getActiveTeamMemberships(adminDb, decoded.uid, teams);
      return reply({ teams: teams.map(snapshotData), joinedIds });
    }
    if (resource === "challengeList") {
      const { state, activityType, monthStart, monthEnd } = body.filters ?? {};
      if (
        (state !== "active" && state !== "planned" && state !== "completed" && state !== "current") ||
        (activityType !== "all" && !isActivityType(activityType)) || (state !== "current" && (!isValidDateOnly(monthStart) || !isValidDateOnly(monthEnd) || monthStart > monthEnd))
      ) {
        return NextResponse.json({ error: "Neplatný filtr výzev." }, { status: 400 });
      }

      const snapshot = await adminDb.collection("challenges").where("state", state === "current" ? "in" : "==", state === "current" ? ["active", "planned"] : state).get();
      const visible = snapshot.docs.filter(doc => {
        const challenge = doc.data();
        return !challenge.deleting && (activityType === "all" || challenge.activityType === activityType) &&
          typeof challenge.startDate === "string" && typeof challenge.endDate === "string" &&
          typeof challenge.name === "string" &&
          (state === "current" || (challenge.startDate <= monthEnd && challenge.endDate >= monthStart));
      });
      const items = visible.map(doc => ({ ...doc.data(), id: doc.id }) as ChallengeData)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, "cs") || a.id.localeCompare(b.id));
      const joinedIds: string[] = [];
      const myResults: Record<string,number> = {};
      // Batch the caller's memberships without re-reading the challenge documents.
      const teamChallenges = items.filter(item => item.scope === "teams");
      if (teamChallenges.length) {
        const teamIds = await getActiveTeamMemberships(adminDb, decoded.uid);
        for (const challenge of teamChallenges) {
          if (challenge.teamIds?.some(id => teamIds.includes(id))) joinedIds.push(challenge.id);
        }
      }
      const membershipRefs = visible.filter(doc => doc.data().scope !== "teams")
        .map(doc => doc.ref.collection("participants").doc(decoded.uid));
      const batchSize = 200;
      for (let offset = 0; offset < membershipRefs.length; offset += batchSize) {
        const memberships = await adminDb.getAll(...membershipRefs.slice(offset, offset + batchSize));
        for (const membership of memberships) {
          const challengeId = membership.ref.parent.parent?.id;
          if (challengeId && membership.data()?.active === true) { joinedIds.push(challengeId); const data=membership.data(); myResults[challengeId]=Number(data?.finalResult ?? data?.result ?? 0); }
        }
      }
      return reply({ items, joinedIds, myResults } satisfies ChallengeList);
    }
    if (resource === "teams" || resource === "challenges") {
      const snapshot = await adminDb.collection(collectionName).get();
      return reply(snapshot.docs.filter(snap => !snap.data().deleting).map(snapshotData));
    }
    if (!["team", "challenge", "teamMembers", "challengeParticipants", "challengeMembership"].includes(resource)) return NextResponse.json({ error: "Neznámý požadavek." }, { status: 400 });
    if (!id || id.includes("/")) return NextResponse.json({ error: "Chybí platné ID." }, { status: 400 });
    const ref = adminDb.collection(collectionName).doc(id);
    const parent = await ref.get();
    if (!parent.exists || parent.data()?.deleting) return reply(null);
    if (resource === "team" || resource === "challenge") return reply(snapshotData(parent));
    if (resource === "teamMembers" || resource === "challengeParticipants") {
      const members = await ref.collection(resource === "teamMembers" ? "members" : "participants").where("active", "==", true).get();
      return reply(members.docs.map(snapshotData));
    }
    if (resource === "challengeMembership") {
      // Membership state is only returned for the authenticated caller.
      const member = await ref.collection("participants").doc(decoded.uid).get();
      return reply(member.exists ? snapshotData(member) : null);
    }
    return NextResponse.json({ error: "Neznámý požadavek." }, { status: 400 });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError) return NextResponse.json({ error: authError.message }, { status: authError.status });
    console.error("POST /api/community/read:", error);
    return NextResponse.json({ error: "Data se nepodařilo načíst." }, { status: 500 });
  }
}
