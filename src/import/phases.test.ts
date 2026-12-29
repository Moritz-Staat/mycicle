import { describe, expect, it } from 'vitest';
import type { NfpCycle, NfpData } from './mynfp';
import { fertileRange, fertileWindow, isFertile, nextFertileFrom, periodEnd, phaseOf, phaseSummaries } from './phases';
import { addDays } from './stats';

// Ausschließlich erfundene Werte.
const cycle = (number: number, start: string, o: Partial<NfpCycle> = {}, last = o.length ?? 12): NfpCycle => ({
  number, start, ...o,
  days: Array.from({ length: last }, (_, i) => ({
    date: addDays(start, i), cycleDay: i + 1, excluded: false,
    temperature: o.firstHigh && i + 1 >= o.firstHigh ? 36.8 : 36.4,
    bleeding: i < 4 ? 'normal' : undefined,
    sleepHours: 7, breast: i > 22 ? 'gespannt' : undefined,
  })),
});
const done = { length: 28, firstHigh: 16, infertileUntil: 6, infertileFrom: 18 };
const data: NfpData = {
  cycles: [
    cycle(1, '2030-01-01', done),
    cycle(2, '2030-01-29', { ...done, infertileUntil: 5, infertileFrom: 20, firstHigh: 18 }),
    cycle(3, '2030-02-26', done),
    cycle(4, '2030-03-26', { infertileUntil: 5 }),
  ],
  firstDay: '2030-01-01', lastDay: '2030-04-06', dayCount: 96, skippedRows: 0,
};
const [first, , , open] = data.cycles;

describe('fruchtbare Tage', () => {
  it('zählt den Tag "Unfruchtbar ab" noch als fruchtbar', () => {
    expect(fertileWindow(first)).toEqual({ from: 7, to: 18 });
    expect([6, 7, 18, 19].map((d) => isFertile(first, d))).toEqual([false, true, true, false]);
  });
  it('bleibt ohne Auswertung des Endes fruchtbar', () => {
    expect(fertileWindow(open)).toEqual({ from: 6, to: null });
    expect(isFertile(open, 60)).toBe(true);
  });
  it('macht ohne Auswertung keine Aussage', () => {
    const c = cycle(9, '2030-01-01');
    expect(fertileWindow(c)).toBeNull();
    expect(isFertile(c, 2)).toBeNull();
  });
  it('ist ohne Angabe zum Zyklusanfang ab Tag 1 fruchtbar', () => {
    expect(fertileWindow(cycle(9, '2030-01-01', { infertileFrom: 18 }))).toEqual({ from: 1, to: 18 });
  });
  it('nimmt für die Spanne den frühesten und spätesten Tag', () => {
    expect(fertileRange(data)).toEqual({ from: 6, to: 20, count: 3 });
    expect(nextFertileFrom(data, '2030-04-06')).toBe('2030-04-28');
  });
});

describe('Phasen', () => {
  it('erkennt das Ende der Periode auch mit einer Lücke', () => {
    const c = cycle(9, '2030-01-01');
    c.days[2].bleeding = undefined;
    expect(periodEnd(c)).toBe(4);
  });
  it('teilt einen ausgewerteten Zyklus ein', () => {
    expect([4, 5, 12, 13, 15, 16, 28].map((d) => phaseOf(data, first, d)))
      .toEqual(['menstruation', 'follicular', 'follicular', 'ovulation', 'ovulation', 'luteal', 'luteal']);
  });
  it('legt sich im offenen Zyklus nach dem frühesten Eisprung nicht fest', () => {
    expect(phaseOf(data, open, 12)).toBe('follicular');
    expect(phaseOf(data, open, 13)).toBeNull();
  });
  it('fasst nur ausgewertete Zyklen zusammen', () => {
    const s = phaseSummaries(data);
    expect(s.cycles).toBe(3);
    expect(s.phases.find((p) => p.phase === 'luteal')).toMatchObject({ from: 16, to: 28, temperature: 36.8, sleep: 7, breastDays: 15 });
  });
});
