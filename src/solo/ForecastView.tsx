import { useMemo } from 'react';
import type { NfpData } from '../import/mynfp';
import { MIN_CYCLES, backtest, isLikely } from '../import/forecast';
import type { DayForecast, Forecast, Range } from '../import/forecast';
import { addDays, localToday } from '../import/stats';
import { CalendarExport } from './CalendarExport';
import { dateDay, dateLong, monthName, plural } from './format';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const span = (r: Range) => (r.from === r.to ? dateDay(r.from) : `${dateDay(r.from)} bis ${dateDay(r.to)}`);

function describe(d: DayForecast | undefined) {
  const word = (p: number) => (isLikely(p) ? 'wahrscheinlich' : 'möglicherweise');
  if (!d) return '';
  return [d.fertile > 0 && `${word(d.fertile)} fruchtbar`, d.period > 0 && `${word(d.period)} Periode`].filter(Boolean).join(', ');
}

function Month({ first, days, today }: { first: string; days: Map<string, DayForecast>; today: string }) {
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <table>
      <caption>{monthName(first)}</caption>
      <thead><tr>{WEEKDAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
      <tbody>
        {weeks.map((week, i) => (
          <tr key={i}>
            {week.map((iso, j) => {
              if (!iso) return <td key={j} />;
              const d = days.get(iso);
              const text = describe(d);
              const cls = [
                d && d.fertile > 0 && (isLikely(d.fertile) ? 'f-likely' : 'f-possible'),
                iso < today && 'is-past',
                iso === today && 'is-today',
              ].filter(Boolean).join(' ');
              return (
                <td key={j} className={cls || undefined} title={text ? `${dateLong(iso)}: ${text}` : undefined}>
                  {Number(iso.slice(8))}
                  {text && <span className="sr">, {text}</span>}
                  {d && d.period > 0 && <i className={isLikely(d.period) ? 'p-likely' : 'p-possible'} />}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ForecastView({ data, forecast }: { data: NfpData; forecast: Forecast }) {
  const check = useMemo(() => backtest(data), [data]);
  const today = localToday();

  if (forecast.status !== 'ok') {
    return (
      <section className="forecast" aria-labelledby="forecast-title">
        <h2 id="forecast-title">Prognose</h2>
        <p className="intro">
          {forecast.status === 'outdated'
            ? 'Seit dem letzten Eintrag hat wahrscheinlich ein neuer Zyklus begonnen. Mit einem aktuellen Export rechnet mycycle die nächsten Zyklen voraus.'
            : `Dafür braucht es mindestens ${MIN_CYCLES} vollständig ausgewertete Zyklen. Im Export sind es ${forecast.basis}.`}
        </p>
      </section>
    );
  }

  const { cycles, days } = forecast;
  const lastCycle = cycles[cycles.length - 1];
  const end = lastCycle.likely?.to ?? lastCycle.ovulation;
  const months: string[] = [];
  for (let m = `${today.slice(0, 7)}-01`; m <= end; m = `${addDays(m, 31).slice(0, 7)}-01`) months.push(m);

  return (
    <section className="forecast" aria-labelledby="forecast-title">
      <h2 id="forecast-title">Prognose</h2>
      <p className="intro">Berechnet aus den letzten {forecast.basis} ausgewerteten Zyklen. Je weiter voraus, desto ungenauer.</p>
      <div className="outlook">
        {cycles.map((c, i) => (
          <div key={c.periodExpected}>
            <h3>{i === 0 ? 'Nächster Zyklus' : 'Übernächster Zyklus'}</h3>
            <dl>
              <div><dt>Wahrscheinlich fruchtbar</dt><dd>{c.likely ? <mark>{span(c.likely)}</mark> : 'Nicht genau genug vorhersagbar'}</dd></div>
              <div><dt>Möglich</dt><dd>{span(c.possible)}</dd></div>
              <div><dt>Eisprung</dt><dd>Etwa {dateDay(c.ovulation)}</dd></div>
              <div><dt>Beginn der Periode</dt><dd>Etwa {dateDay(c.periodExpected)}{c.period.from !== c.period.to && ` (${span(c.period)})`}</dd></div>
            </dl>
          </div>
        ))}
      </div>
      <div className="months">
        {months.map((m) => <Month key={m} first={m} days={days} today={today} />)}
      </div>
      <ul className="legend">
        <li><i className="f-likely" />Wahrscheinlich fruchtbar</li>
        <li><i className="f-possible" />Möglich fruchtbar</li>
        <li><i className="p-likely" />Periode wahrscheinlich</li>
        <li><i className="p-possible" />Periode möglich</li>
      </ul>
      <p className="small">
        {check && check.tested >= 3 && `Rückblick auf ${plural(check.tested, 'früheren Zyklus', 'frühere Zyklen')}: In ${check.covered} davon lagen alle fruchtbaren Tage im möglichen Bereich, der Eisprung lag im Mittel ${plural(check.ovulationError, 'Tag', 'Tage')} neben der Schätzung. `}
        Tage ohne Farbe sind nicht sicher unfruchtbar.
      </p>
      <CalendarExport forecast={forecast} cycleStart={data.cycles[data.cycles.length - 1].start} />
    </section>
  );
}
