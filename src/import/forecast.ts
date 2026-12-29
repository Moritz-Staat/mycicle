import type { NfpCycle, NfpData } from './mynfp';
import { daysBetween } from './mynfp';
import { fertileWindow, isFertile, lastCycleDay, periodEnd } from './phases';
import { addDays } from './stats';

/** So viele vollständig ausgewertete Zyklen braucht die Prognose mindestens. */
export const MIN_CYCLES = 6;
const RECENT = 12;
const LIKELY = 0.5;

export interface Range { from: string; to: string }

export interface CycleForecast {
  /** Möglicher Beginn der Periode, vom kürzesten bis zum längsten Verlauf. */
  period: Range;
  /** Mittlerer Verlauf. */
  periodExpected: string;
  /** Übliche Dauer der Periode in Tagen. */
  periodDays: number;
  /** Tage, die in mindestens der Hälfte der Verläufe fruchtbar sind. */
  likely: Range | null;
  /** Tage, die in irgendeinem Verlauf fruchtbar sind. */
  possible: Range;
  ovulation: string;
}

export interface DayForecast { period: number; fertile: number }

export type Forecast =
  | { status: 'ok'; cycles: CycleForecast[]; days: Map<string, DayForecast>; basis: number }
  | { status: 'few-cycles'; basis: number }
  | { status: 'outdated' };

interface Sample { length: number; from: number; to: number; high: number; period: number }

/** Wahrscheinlichkeit je Tag, gezählt ab Beginn des laufenden Zyklus. */
type Dist = Map<number, number>;

const add = (d: Dist, key: number, p: number) => d.set(key, (d.get(key) ?? 0) + p);

function samples(data: NfpData): Sample[] {
  return data.cycles.flatMap((c) => {
    const w = fertileWindow(c);
    if (!c.length || !c.firstHigh || !w || w.to === null) return [];
    return [{ length: c.length, from: w.from, to: w.to, high: c.firstHigh, period: Math.max(1, periodEnd(c)) }];
  }).slice(-RECENT);
}

function quantile(d: Dist, q: number): number {
  let sum = 0;
  const keys = [...d.keys()].sort((a, b) => a - b);
  for (const k of keys) {
    sum += d.get(k)!;
    if (sum >= q - 1e-9) return k;
  }
  return keys[keys.length - 1];
}

/** Mögliche Längen des laufenden Zyklus. Nach dem Temperaturanstieg zählt nur noch die Hochlage. */
function currentLengths(c: NfpCycle, s: Sample[]): number[] {
  const all = c.firstHigh ? s.map((x) => c.firstHigh! + x.length - x.high) : s.map((x) => x.length);
  return all.filter((n) => n >= lastCycleDay(c));
}

export function forecast(data: NfpData, today: string, ahead = 2): Forecast {
  const s = samples(data);
  if (s.length < MIN_CYCLES) return { status: 'few-cycles', basis: s.length };

  const current = data.cycles[data.cycles.length - 1];
  const lengths = currentLengths(current, s);
  // Hätte inzwischen sicher ein neuer Zyklus begonnen, fehlt die Grundlage.
  if (!lengths.length || daysBetween(current.start, today) >= Math.max(...lengths)) return { status: 'outdated' };

  const days = new Map<string, DayForecast>();
  const mark = (offset: number, key: keyof DayForecast, p: number) => {
    const iso = addDays(current.start, offset);
    const d = days.get(iso) ?? { period: 0, fertile: 0 };
    d[key] = Math.min(1, d[key] + p);
    days.set(iso, d);
  };

  // Laufender Zyklus: Eingetragenes gilt, der Rest folgt den früheren Zyklen.
  const last = lastCycleDay(current);
  const own = fertileWindow(current);
  for (let n = 1; n <= last; n++) {
    if (n <= periodEnd(current)) mark(n - 1, 'period', 1);
    if (isFertile(current, n)) mark(n - 1, 'fertile', 1);
  }
  if (own && own.to !== null) {
    for (let n = Math.max(last + 1, own.from); n <= own.to; n++) mark(n - 1, 'fertile', 1);
  } else {
    // Mit bekanntem Anstieg verschiebt sich das Ende mit ihm.
    const ends = s.map((x) => (current.firstHigh ? current.firstHigh + x.to - x.high : x.to));
    const open = ends.filter((to) => to > last);
    for (let n = last + 1; n <= Math.max(last, ...open); n++) {
      const hits = s.filter((x, i) => n >= (own?.from ?? x.from) && ends[i] >= n).length;
      if (open.length) mark(n - 1, 'fertile', Math.min(1, hits / open.length));
    }
  }

  let starts: Dist = new Map();
  for (const n of lengths) add(starts, n, 1 / lengths.length);

  const periods = s.map((x) => x.period).sort((a, b) => a - b);
  const periodDays = periods[Math.floor(periods.length / 2)];

  const cycles: CycleForecast[] = [];
  for (let k = 0; k < ahead; k++) {
    const fertile: Dist = new Map();
    const ovulation: Dist = new Map();
    const next: Dist = new Map();
    for (const [start, p] of starts) {
      for (const x of s) {
        const q = p / s.length;
        for (let n = x.from; n <= x.to; n++) add(fertile, start + n - 1, q);
        for (let n = 1; n <= x.period; n++) mark(start + n - 1, 'period', q);
        // Der Eisprung liegt meist ein bis zwei Tage vor der ersten höheren Messung.
        add(ovulation, start + x.high - 2, q);
        add(next, start + x.length, q);
      }
    }
    for (const [offset, p] of fertile) mark(offset, 'fertile', p);

    const range = (keys: number[]): Range => ({
      from: addDays(current.start, Math.min(...keys)),
      to: addDays(current.start, Math.max(...keys)),
    });
    const likely = [...fertile].filter(([, p]) => p >= LIKELY - 1e-9).map(([o]) => o);
    cycles.push({
      period: range([...starts.keys()]),
      periodExpected: addDays(current.start, quantile(starts, 0.5)),
      periodDays,
      likely: likely.length ? range(likely) : null,
      possible: range([...fertile.keys()]),
      ovulation: addDays(current.start, quantile(ovulation, 0.5)),
    });
    starts = next;
  }
  return { status: 'ok', cycles, days, basis: s.length };
}

export const isLikely = (p: number) => p >= LIKELY - 1e-9;

/** Wahrscheinlich fruchtbare Tage im laufenden Zyklus. */
export function currentLikely(f: Forecast & { status: 'ok' }): Range | null {
  const days = [...f.days].filter(([d, p]) => d < f.cycles[0].period.from && isLikely(p.fertile)).map(([d]) => d).sort();
  return days.length ? { from: days[0], to: days[days.length - 1] } : null;
}

export interface Backtest {
  tested: number;
  /** Zyklen, deren fruchtbare Tage alle im möglichen Bereich lagen. */
  covered: number;
  /** Median der Abweichung des geschätzten Eisprungs in Tagen. */
  ovulationError: number;
}

/**
 * Prüft die Methode an der Vergangenheit: Für jeden Zyklus wird die Prognose
 * nur mit den Daten gerechnet, die zu Beginn des Zyklus davor bekannt waren.
 */
export function backtest(data: NfpData): Backtest | null {
  let covered = 0;
  const errors: number[] = [];
  for (let i = 1; i < data.cycles.length; i++) {
    const actual = data.cycles[i];
    const before = data.cycles[i - 1];
    const w = fertileWindow(actual);
    if (!before.length || !actual.firstHigh || !w || w.to === null) continue;
    const opened: NfpCycle = { number: before.number, start: before.start, days: before.days.slice(0, 1) };
    const past: NfpData = { ...data, cycles: [...data.cycles.slice(0, i - 1), opened] };
    const f = forecast(past, before.start, 1);
    if (f.status !== 'ok') continue;
    const { possible, ovulation } = f.cycles[0];
    if (addDays(actual.start, w.from - 1) >= possible.from && addDays(actual.start, w.to - 1) <= possible.to) covered++;
    errors.push(Math.abs(daysBetween(ovulation, addDays(actual.start, actual.firstHigh - 2))));
  }
  if (!errors.length) return null;
  errors.sort((a, b) => a - b);
  return { tested: errors.length, covered, ovulationError: errors[Math.floor(errors.length / 2)] };
}
