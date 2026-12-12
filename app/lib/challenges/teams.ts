import { Timestamp, type DocumentReference, type Firestore } from "firebase-admin/firestore";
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

export async function reconcileTeamChallenge(db: Firestore, ref: DocumentReference) {
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const challenge = snapshot.data() as ChallengeData | undefined;
    if (challenge?.scope !== "teams" || challenge.deleting || challenge.state === "completed") return;
    const now = new Date();
    const today = teamDay(now);
    if (today < challenge.startDate) return;

    const entries = (challenge.teamStandings || []).map(entry => ({
      entry,
      joinedAt: parseActivityDate(entry.joinedAt)?.getTime() ?? Infinity,
    })).sort((a, b) => a.joinedAt - b.joinedAt || a.entry.id.localeCompare(b.entry.id));
    const contributions = await Promise.all(entries.map(async ({ entry, joinedAt }) => {
      if (!Number.isFinite(joinedAt)) return null;
      const team = db.collection("teams").doc(entry.id);
      const parent = await tx.get(team);
      if (!parent.exists || parent.data()?.deleting) return null;
      const runs = await tx.get(team.collection("activityContributions")
        .where("timestamp", ">=", new Date(joinedAt))
        .select("timestamp", "type", "km", "repetitions"));
      return { name: String(parent.data()?.name || entry.name), runs: runs.docs };
    }));

    const counted = new Set<string>();
    const teamStandings = rankTeams(entries.map(({ entry, joinedAt }, index) => {
      const team = contributions[index];
      if (!team) return entry;
      let result = 0;
      for (const run of team.runs) {
        if (counted.has(run.id)) continue;
        const data = run.data();
        if (recordActivityType(data) !== challenge.activityType) continue;
        const date = parseActivityDate(data.timestamp);
        if (!date || +date < joinedAt || +date > +now) continue;
        const day = teamDay(date);
        if (day < challenge.startDate || day > challenge.endDate) continue;
        counted.add(run.id);
        result += activityAmount(data);
      }
      return { ...entry, name: team.name, result: Number(result.toFixed(2)) };
    }));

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
