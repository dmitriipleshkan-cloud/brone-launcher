// Play statistics, counted by the launcher from game sessions (start to exit). Kept in <root>/stats.json.
import path from 'node:path';
import { readJson, writeJson, type Layout } from './paths.ts';

export type Stats = {
  totalMs: number;       // all time in the game
  sessions: number;      // launches that lasted at least a minute
  longestMs: number;
  firstPlayed: number | null;
  lastPlayed: number | null;
  days: Record<string, number>; // YYYY-MM-DD -> ms, the last 60 days
  worlds: Record<string, number>; // world folder -> ms (sessions started straight into a world)
};

const file = (L: Layout) => path.join(L.root, 'stats.json');
const empty = (): Stats => ({ totalMs: 0, sessions: 0, longestMs: 0, firstPlayed: null, lastPlayed: null, days: {}, worlds: {} });

export function loadStats(L: Layout): Stats {
  return { ...empty(), ...readJson<Partial<Stats>>(file(L), {}) };
}

export function recordSession(L: Layout, startedAt: number, endedAt: number, world: string | null): Stats {
  const ms = Math.max(0, endedAt - startedAt);
  const s = loadStats(L);
  if (ms < 60_000) return s; // a crash on start or a quick look is not a session
  s.totalMs += ms;
  s.sessions += 1;
  s.longestMs = Math.max(s.longestMs, ms);
  s.firstPlayed ??= startedAt;
  s.lastPlayed = endedAt;
  const day = new Date(startedAt).toISOString().slice(0, 10);
  s.days[day] = (s.days[day] || 0) + ms;
  const keep = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
  for (const d of Object.keys(s.days)) if (d < keep) delete s.days[d];
  if (world) s.worlds[world] = (s.worlds[world] || 0) + ms;
  writeJson(file(L), s);
  return s;
}
