import type { Forecast, Range } from './forecast';
import { isLikely } from './forecast';
import { addDays } from './stats';

type Kind = 'likely' | 'possible' | 'ovulation' | 'period';

export interface CalendarEvent extends Range { uid: string; kind: Kind; note: string }

const TITLE: Record<Kind, string> = {
  likely: 'Wahrscheinlich fruchtbar',
  possible: 'Möglich fruchtbar',
  ovulation: 'Eisprung (geschätzt)',
  period: 'Periode erwartet',
};
/** Farben statt Klartext, für Kalender, die andere sehen. */
const NEUTRAL: Record<Kind, string> = { likely: 'Gelb', possible: 'Hellgelb', ovulation: 'Punkt', period: 'Rot' };

const german = (iso: string) => iso.split('-').reverse().join('.');

export function calendarEvents(forecast: Forecast & { status: 'ok' }, cycleStart: string, today: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const uid = (kind: Kind, n: number) => `${cycleStart}-${n}-${NEUTRAL[kind].toLowerCase()}`;

  // Rest des laufenden Zyklus: fruchtbare Tage vor der nächsten Periode.
  const rest = [...forecast.days]
    .filter(([d, p]) => d >= today && d < forecast.cycles[0].period.from && p.fertile > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  for (const kind of ['possible', 'likely'] as const) {
    const days = rest.filter(([, p]) => kind === 'possible' || isLikely(p.fertile)).map(([d]) => d);
    if (days.length) events.push({ uid: uid(kind, 0), kind, from: days[0], to: days[days.length - 1], note: 'Laufender Zyklus' });
  }

  forecast.cycles.forEach((c, i) => {
    const n = i + 1;
    events.push({ uid: uid('period', n), kind: 'period', from: c.periodExpected, to: c.periodExpected, note: `Beginn zwischen ${german(c.period.from)} und ${german(c.period.to)}` });
    events.push({ uid: uid('possible', n), kind: 'possible', ...c.possible, note: 'Gesamter möglicher Zeitraum' });
    if (c.likely) events.push({ uid: uid('likely', n), kind: 'likely', ...c.likely, note: 'In mindestens der Hälfte der berechneten Verläufe' });
    events.push({ uid: uid('ovulation', n), kind: 'ovulation', from: c.ovulation, to: c.ovulation, note: 'Kann um mehrere Tage abweichen' });
  });
  return events;
}

const escape = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

/** RFC 5545: höchstens 75 Bytes je Zeile, ohne Umlaute zu zerteilen. */
function fold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let part = '';
  for (const c of line) {
    if (size(part + c) > 75) { out.push(part); part = ' '; }
    part += c;
  }
  return [...out, part].join('\r\n');
}

export function toIcs(events: CalendarEvent[], now: Date, neutral: boolean): string {
  const compact = (iso: string) => iso.replaceAll('-', '');
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const sequence = Math.floor(now.getTime() / 60_000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kalender//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${neutral ? 'Kalender' : 'mycycle Prognose'}`,
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${sequence}`,
      `DTSTART;VALUE=DATE:${compact(e.from)}`,
      // Das Ende ganztägiger Termine zählt nicht mit.
      `DTEND;VALUE=DATE:${compact(addDays(e.to, 1))}`,
      `SUMMARY:${escape((neutral ? NEUTRAL : TITLE)[e.kind])}`,
      ...(neutral ? [] : [`DESCRIPTION:${escape(`${e.note}. Prognose vom ${german(now.toISOString().slice(0, 10))}, nicht zur Verhütung.`)}`]),
      'TRANSP:TRANSPARENT',
      'CLASS:PRIVATE',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n');
}
