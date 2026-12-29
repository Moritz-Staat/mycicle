import { describe, expect, it } from 'vitest';
import { calendarEvents, toIcs } from './calendar';
import type { Forecast } from './forecast';

// Ausschließlich erfundene Werte.
const forecast: Forecast & { status: 'ok' } = {
  status: 'ok', basis: 6,
  days: new Map([
    ['2030-01-09', { period: 0, fertile: 1 }], ['2030-01-10', { period: 0, fertile: 1 }],
    ['2030-01-11', { period: 0, fertile: 0.5 }], ['2030-01-12', { period: 0, fertile: 0.2 }],
    ['2030-02-05', { period: 0, fertile: 1 }],
  ]),
  cycles: [{
    period: { from: '2030-01-28', to: '2030-02-02' }, periodExpected: '2030-01-30',
    likely: { from: '2030-02-05', to: '2030-02-28' }, possible: { from: '2030-02-03', to: '2030-03-02' }, ovulation: '2030-02-14',
  }],
};
const events = calendarEvents(forecast, '2030-01-01', '2030-01-10');
const now = new Date('2030-01-10T08:00:00Z');

describe('Kalenderdatei', () => {
  it('enthält den Rest des laufenden Zyklus ab heute', () => {
    expect(events.filter((e) => e.uid.includes('-0-')).map((e) => [e.kind, e.from, e.to]))
      .toEqual([['possible', '2030-01-10', '2030-01-12'], ['likely', '2030-01-10', '2030-01-11']]);
  });
  it('setzt das Ende auf den Folgetag, auch über den Monat', () => {
    const ics = toIcs(events, now, false);
    expect(ics).toContain('DTSTART;VALUE=DATE:20300205\r\nDTEND;VALUE=DATE:20300301\r\nSUMMARY:Wahrscheinlich fruchtbar');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
  });
  it('hält Zeilen unter 75 Bytes und lässt den Text unversehrt', () => {
    const ics = toIcs(events, now, false);
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(ics.replaceAll('\r\n ', '')).toContain('Prognose vom 10.01.2030\\, nicht zur Verhütung.');
  });
  it('verrät im neutralen Modus nichts', () => {
    expect(toIcs(events, now, true)).not.toMatch(/frucht|period|eisprung|ovulation|likely|possible|zyklus|mycycle|verhütung/i);
  });
  it('behält die Kennungen bei einer neuen Prognose', () => {
    expect(new Set(events.map((e) => e.uid)).size).toBe(events.length);
    expect(calendarEvents(forecast, '2030-01-01', '2030-01-11').map((e) => e.uid)).toEqual(events.map((e) => e.uid));
  });
});
