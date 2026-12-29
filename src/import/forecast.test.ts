import { describe, expect, it } from 'vitest';
import type { NfpCycle, NfpData } from './mynfp';
import { backtest, currentLikely, forecast } from './forecast';
import { addDays } from './stats';

// Ausschließlich erfundene Werte.
function build(lengths: number[], open: Partial<NfpCycle> & { last: number }): NfpData {
  let start = '2030-01-01';
  const make = (number: number, last: number, o: Partial<NfpCycle>): NfpCycle => ({
    number, start, ...o,
    days: Array.from({ length: last }, (_, i) => ({ date: addDays(start, i), cycleDay: i + 1, excluded: false, bleeding: i < 4 ? 'normal' : undefined })),
  });
  const cycles = lengths.map((length, i) => {
    // Hochlage immer 12 Tage, fruchtbar bis zum dritten Tag danach.
    const c = make(i + 1, length, { length, firstHigh: length - 11, infertileUntil: 5, infertileFrom: length - 9 });
    start = addDays(start, length);
    return c;
  });
  const { last, ...rest } = open;
  cycles.push(make(lengths.length + 1, last, rest));
  return { cycles, firstDay: '2030-01-01', lastDay: addDays(start, last - 1), dayCount: 0, skippedRows: 0 };
}
const startOf = (d: NfpData) => d.cycles[d.cycles.length - 1].start;
const ok = (d: NfpData, today = d.lastDay) => {
  const f = forecast(d, today);
  if (f.status !== 'ok') throw new Error(f.status);
  return f;
};

describe('Prognose', () => {
  it('trifft regelmäßige Zyklen auf den Tag', () => {
    const d = build(Array(6).fill(28), { last: 3, infertileUntil: 5 });
    const s = startOf(d);
    const [next, second] = ok(d).cycles;
    expect(next).toEqual({
      period: { from: addDays(s, 28), to: addDays(s, 28) },
      periodExpected: addDays(s, 28),
      periodDays: 4,
      likely: { from: addDays(s, 33), to: addDays(s, 46) },
      possible: { from: addDays(s, 33), to: addDays(s, 46) },
      ovulation: addDays(s, 43),
    });
    expect(second.period.from).toBe(addDays(s, 56));
  });
  it('wird bei schwankenden Zyklen mit jedem Zyklus unschärfer', () => {
    const d = build([26, 28, 30, 27, 29, 32], { last: 3 });
    const s = startOf(d);
    const [a, b] = ok(d).cycles;
    expect(a.period).toEqual({ from: addDays(s, 26), to: addDays(s, 32) });
    expect(b.period).toEqual({ from: addDays(s, 52), to: addDays(s, 64) });
    expect(a.possible.from < a.likely!.from && a.possible.to > a.likely!.to).toBe(true);
  });
  it('schließt Längen aus, die schon überschritten sind', () => {
    const d = build([26, 28, 30, 27, 29, 32], { last: 29 });
    expect(ok(d).cycles[0].period.from).toBe(addDays(startOf(d), 29));
  });
  it('rechnet nach dem Temperaturanstieg mit der Hochlage', () => {
    const d = build([26, 28, 30, 27, 29, 32], { last: 22, firstHigh: 20 });
    expect(ok(d).cycles[0].period).toEqual({ from: addDays(startOf(d), 31), to: addDays(startOf(d), 31) });
  });
  it('führt das offene Fenster im laufenden Zyklus fort', () => {
    const d = build(Array(6).fill(28), { last: 10, infertileUntil: 5 });
    const f = ok(d);
    const at = (n: number) => f.days.get(addDays(startOf(d), n - 1))?.fertile ?? 0;
    expect([5, 6, 10, 11, 19, 20].map(at)).toEqual([0, 1, 1, 1, 1, 0]);
  });
  it('sagt am ersten Tag die fruchtbaren Tage des neuen Zyklus voraus', () => {
    const d = build(Array(6).fill(28), { last: 1 });
    expect(currentLikely(ok(d))).toEqual({ from: addDays(startOf(d), 5), to: addDays(startOf(d), 18) });
  });
  it('hält Wahrscheinlichkeiten zwischen 0 und 1', () => {
    for (const v of ok(build([26, 35, 24, 27, 29, 32], { last: 3 })).days.values()) {
      expect(v.fertile).toBeGreaterThanOrEqual(0);
      expect(v.fertile).toBeLessThanOrEqual(1);
      expect(v.period).toBeLessThanOrEqual(1);
    }
  });
  it('verweigert die Prognose bei zu wenigen oder zu alten Daten', () => {
    expect(forecast(build([28, 28, 28], { last: 3 }), '2030-04-01').status).toBe('few-cycles');
    const d = build(Array(6).fill(28), { last: 3 });
    expect(forecast(d, addDays(startOf(d), 27)).status).toBe('ok');
    expect(forecast(d, addDays(startOf(d), 28)).status).toBe('outdated');
  });
});

describe('Rückblick', () => {
  it('nutzt nur Wissen aus der Zeit davor', () => {
    const steady = Array(8).fill(28);
    expect(backtest(build(steady, { last: 1 }))).toEqual({ tested: 1, covered: 1, ovulationError: 0 });
    // Ein plötzlich langer Zyklus darf im Rückblick nicht als vorhergesagt gelten.
    expect(backtest(build([...steady.slice(0, 7), 40], { last: 1 }))).toEqual({ tested: 1, covered: 0, ovulationError: 12 });
  });
});
