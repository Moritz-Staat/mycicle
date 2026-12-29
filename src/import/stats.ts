import type { NfpData } from './mynfp';
import { daysBetween } from './mynfp';

export interface CycleStats {
  count: number;
  median: number;
  min: number;
  max: number;
}

/** Statistik der letzten zwölf abgeschlossenen Zyklen. */
export function cycleStats(data: NfpData): CycleStats | null {
  const lengths = data.cycles.flatMap((c) => c.length ?? []).slice(-12).sort((a, b) => a - b);
  if (!lengths.length) return null;
  const mid = Math.floor(lengths.length / 2);
  const median = lengths.length % 2 ? lengths[mid] : Math.round((lengths[mid - 1] + lengths[mid]) / 2);
  return { count: lengths.length, median, min: lengths[0], max: lengths[lengths.length - 1] };
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Zeitraum der nächsten Periode aus kürzestem und längstem Zyklus; null ohne Grundlage oder wenn er vorbei ist. */
export function nextPeriod(data: NfpData, today: string): { from: string; to: string } | null {
  const stats = cycleStats(data);
  if (!stats || stats.count < 3) return null;
  const start = data.cycles[data.cycles.length - 1].start;
  const range = { from: addDays(start, stats.min), to: addDays(start, stats.max) };
  return range.to < today ? null : range;
}

export const dataAge = (data: NfpData, today: string) => Math.max(0, daysBetween(data.lastDay, today));
