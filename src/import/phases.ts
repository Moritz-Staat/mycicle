import type { NfpCycle, NfpData, NfpDay } from './mynfp';
import { addDays, nextPeriod } from './stats';

export type Phase = 'menstruation' | 'follicular' | 'ovulation' | 'luteal';
export const PHASES: Phase[] = ['menstruation', 'follicular', 'ovulation', 'luteal'];

const RECENT = 12;
/** Der Eisprung liegt meist kurz vor der ersten höheren Messung. */
const OVULATION_DAYS = 3;

export const lastCycleDay = (c: NfpCycle) => c.length ?? c.days[c.days.length - 1].cycleDay;

/** Letzter Tag der Periode; ein einzelner Tag ohne Eintrag unterbricht sie nicht. */
export function periodEnd(cycle: NfpCycle): number {
  let end = 0;
  for (const d of cycle.days) {
    if (d.cycleDay > end + 2 || d.cycleDay > 10) break;
    if (d.bleeding) end = d.cycleDay;
  }
  return end;
}

export interface FertileWindow {
  from: number;
  /** null, solange myNFP das Ende nicht ausgewertet hat. */
  to: number | null;
}

/**
 * Fruchtbare Tage laut myNFP. Die unfruchtbare Zeit beginnt erst am Abend des
 * Tages "Unfruchtbar ab", deshalb zählt dieser Tag noch als fruchtbar.
 */
export function fertileWindow(c: NfpCycle): FertileWindow | null {
  if (c.infertileUntil === undefined && c.infertileFrom === undefined) return null;
  const from = (c.infertileUntil ?? 0) + 1;
  const to = c.infertileFrom ?? null;
  return to !== null && to < from ? null : { from, to };
}

/** null heißt: nicht ausgewertet, also keine Aussage möglich. */
export function isFertile(c: NfpCycle, day: number): boolean | null {
  const w = fertileWindow(c);
  if (!w) return null;
  return day >= w.from && (w.to === null || day <= w.to);
}

const evaluated = (data: NfpData) => data.cycles.filter((c) => c.length && c.firstHigh).slice(-RECENT);

/** Früheste und späteste fruchtbare Tage der letzten Zyklen mit vollständiger Auswertung. */
export function fertileRange(data: NfpData): { from: number; to: number; count: number } | null {
  const windows = data.cycles
    .filter((c) => c.length)
    .map(fertileWindow)
    .filter((w): w is { from: number; to: number } => w !== null && w.to !== null)
    .slice(-RECENT);
  if (windows.length < 3) return null;
  return { from: Math.min(...windows.map((w) => w.from)), to: Math.max(...windows.map((w) => w.to)), count: windows.length };
}

/** Frühester erwarteter Beginn der fruchtbaren Tage im nächsten Zyklus. */
export function nextFertileFrom(data: NfpData, today: string): string | null {
  const period = nextPeriod(data, today);
  const range = fertileRange(data);
  if (!period || !range) return null;
  const from = addDays(period.from, range.from - 1);
  return from > today ? from : null;
}

/** null, wenn sich die Phase ohne bestätigten Temperaturanstieg nicht sagen lässt. */
export function phaseOf(data: NfpData, c: NfpCycle, day: number): Phase | null {
  if (day <= periodEnd(c)) return 'menstruation';
  if (c.firstHigh) {
    if (day >= c.firstHigh) return 'luteal';
    return day >= c.firstHigh - OVULATION_DAYS ? 'ovulation' : 'follicular';
  }
  const highs = evaluated(data).map((e) => e.firstHigh!);
  return highs.length && day < Math.min(...highs) - OVULATION_DAYS ? 'follicular' : null;
}

export interface PhaseSummary {
  phase: Phase;
  days: number;
  /** Üblicher erster und letzter Zyklustag (Median). */
  from: number;
  to: number;
  temperature?: number;
  sleep?: number;
  breastDays: number;
  midPainDays: number;
  digestionDays: number;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Eigene Werte je Phase aus den letzten vollständig ausgewerteten Zyklen. */
export function phaseSummaries(data: NfpData): { cycles: number; phases: PhaseSummary[] } {
  const cycles = evaluated(data);
  const phases = PHASES.flatMap((phase) => {
    const days: NfpDay[] = [];
    const starts: number[] = [];
    const ends: number[] = [];
    for (const c of cycles) {
      const span = Array.from({ length: c.length! }, (_, i) => i + 1).filter((n) => phaseOf(data, c, n) === phase);
      if (!span.length) continue;
      starts.push(span[0]);
      ends.push(span[span.length - 1]);
      days.push(...c.days.filter((d) => d.cycleDay >= span[0] && d.cycleDay <= span[span.length - 1]));
    }
    if (!starts.length) return [];
    const temps = days.filter((d) => d.temperature !== undefined && !d.excluded).map((d) => d.temperature!);
    const sleep = days.flatMap((d) => d.sleepHours ?? []);
    return [{
      phase,
      days: days.length,
      from: Math.round(median(starts)),
      to: Math.round(median(ends)),
      temperature: temps.length ? median(temps) : undefined,
      sleep: sleep.length >= 5 ? sleep.reduce((a, b) => a + b, 0) / sleep.length : undefined,
      breastDays: days.filter((d) => d.breast).length,
      midPainDays: days.filter((d) => d.midPain).length,
      digestionDays: days.filter((d) => d.digestion).length,
    }];
  });
  return { cycles: cycles.length, phases };
}
