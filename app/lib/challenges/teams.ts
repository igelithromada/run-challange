import { pragueMidnight } from "../calendarDates";
import { Timestamp, type DocumentReference, type Firestore, type Transaction, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { ChallengeData, TeamChallengeEntry } from "../../types";
import { activityAmount, recordActivityType } from "../activity";
import { parseActivityDate } from "../runData";
import { teamDay } from "../teams/standings";

export function rankTeams(entries: TeamChallengeEntry[]): TeamChallengeEntry[] {
  const ordered = [...entries].sort((a, b) => b.result - a.result ||
    a.name.localeCompare(b.name, "cs") || a.id.localeCompare(b.id));
  let rank = 0;
  return ordered.map((entry, index) => {
    if (index === 0 || entry.result !== ordered[index - 1].result) rank = index + 1;
    return { ...entry, rank };
  });
}

export async function teamChallengeRuns(db: Firestore, challenge: ChallengeData, now: Date, tx?: Transaction) {
  const entries = (challenge.teamStandings || []).map(entry => ({
    entry,
    joinedAt: parseActivityDate(entry.joinedAt)?.getTime() ?? Infinity,
  })).sort((a, b) => a.joinedAt - b.joinedAt || a.entry.id.localeCompare(b.entry.id));
  const contributions = await Promise.all(entries.map(async ({ entry, joinedAt }) => {
    if (!Number.isFinite(joinedAt)) return null;
    const team = db.collection("teams").doc(entry.id);
    const parent = await (tx ? tx.get(team) : team.get());
    if (!parent.exists || parent.data()?.deleting) return null;
    const query = team.collection("activityContributions")
      .where("timestamp", ">=", new Date(Math.max(joinedAt, +pragueMidnight(challenge.startDate))))
      .where("timestamp", "<", new Date(Math.min(+now+1, +pragueMidnight(challenge.endDate,true))))
      .select("timestamp", "type", "km", "repetitions", "userId", "minutes");
    const runs = await (tx ? tx.get(query) : query.get());
    return { name: String(parent.data()?.name || entry.name), runs: runs.docs };
  }));

  const counted = new Set<string>();
  return entries.map(({ entry, joinedAt }, index) => {
    const team = contributions[index];
    const runs: QueryDocumentSnapshot[] = [];
    if (!team) return { entry, runs, available: false };
    for (const run of team.runs) {
      if (counted.has(run.id)) continue;
      const data = run.data();
      if (recordActivityType(data) !== challenge.activityType) continue;
      const date = parseActivityDate(data.timestamp);
      if (!date || +date < joinedAt || +date > +now) continue;
      const day = teamDay(date);
      if (day < challenge.startDate || day > challenge.endDate) continue;
      counted.add(run.id);
      runs.push(run);
    }
    return { entry: { ...entry, name: team.name }, runs, available: true };
  });
}

function teamChallengeResult(kind: ChallengeData["kind"], runs: QueryDocumentSnapshot[]) {
  if (kind === "activities") return runs.length;
  if (kind === "activeDays") {
    const memberDays = new Set<string>();
    for (const run of runs) {
      const { userId, timestamp } = run.data();
      const date = parseActivityDate(timestamp);
      if (typeof userId === "string" && userId && date) {
        memberDays.add(JSON.stringify([userId, teamDay(date)]));
      }
    }
    return memberDays.size;
  }
  return Number(runs.reduce((sum, run) => sum + activityAmount(run.data()), 0).toFixed(2));
}

export async function reconcileTeamChallenge(db: Firestore, ref: DocumentReference) {
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const challenge = snapshot.data() as ChallengeData | undefined;
    if (challenge?.scope !== "teams" || challenge.deleting || challenge.state === "completed") return;
    const now = new Date();
    const today = teamDay(now);
    if (today < challenge.startDate) return;

    const teams = await teamChallengeRuns(db, challenge, now, tx);
    const teamStandings = rankTeams(teams.map(({entry, runs, available}) => ({
      ...entry,
      result: available ? teamChallengeResult(challenge.kind, runs) : entry.result,
    })));

    const completed = today > challenge.endDate;
    const nextState = completed ? "completed" : "active";
    const previous = challenge.teamStandings || [];
    if (challenge.state === nextState && previous.every((entry, index) => {
      const next = teamStandings[index];
      return next?.id === entry.id && next.name === entry.name && next.result === entry.result && next.rank === entry.rank;
    }) && previous.length === teamStandings.length) return;
    tx.update(ref, {
      state: nextState,
      teamStandings,
      ...(completed ? { completedAt: Timestamp.now() } : {}),
    });
  });
}
