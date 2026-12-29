import type { Forecast, Range } from './forecast';
import { isLikely } from './forecast';
import { addDays } from './stats';

type Kind = 'fertile' | 'period';

export interface CalendarEvent { date: string; kind: Kind }

const TITLE: Record<Kind, string> = { fertile: 'Fruchtbarer Tag', period: 'Periode' };
/** Farben statt Klartext, für Kalender, die andere sehen. */
const NEUTRAL: Record<Kind, string> = { fertile: 'Gelb', period: 'Rot' };
const NOTE: Record<Kind, string> = {
  fertile: 'Wahrscheinlich fruchtbar. Auch Tage ohne Eintrag können fruchtbar sein',
  period: 'Erwartet, kann einige Tage abweichen',
};

const german = (iso: string) => iso.split('-').reverse().join('.');

const eachDay = ({ from, to }: Range) => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

/** Ein Eintrag je Tag, ab heute: wahrscheinlich fruchtbare Tage und erwartete Periode. */
export function calendarEvents(forecast: Forecast & { status: 'ok' }, today: string): CalendarEvent[] {
  const fertile = [...forecast.days]
    .filter(([d, p]) => d < forecast.cycles[0].period.from && isLikely(p.fertile))
    .map(([d]) => d);
  const period: string[] = [];
  for (const c of forecast.cycles) {
    if (c.likely) fertile.push(...eachDay(c.likely));
    period.push(...eachDay({ from: c.periodExpected, to: addDays(c.periodExpected, c.periodDays - 1) }));
  }
  const list = (kind: Kind, dates: string[]) => [...new Set(dates)].filter((d) => d >= today).map((date) => ({ date, kind }));
  return [...list('fertile', fertile), ...list('period', period)].sort((a, b) => a.date.localeCompare(b.date));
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
      `UID:${e.date}-${NEUTRAL[e.kind].toLowerCase()}`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${sequence}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      // Das Ende ganztägiger Termine zählt nicht mit.
      `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`,
      `SUMMARY:${escape((neutral ? NEUTRAL : TITLE)[e.kind])}`,
      ...(neutral ? [] : [`DESCRIPTION:${escape(`${NOTE[e.kind]}. Prognose vom ${german(now.toISOString().slice(0, 10))}, nicht zur Verhütung.`)}`]),
      'TRANSP:TRANSPARENT',
      'CLASS:PRIVATE',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n');
}
