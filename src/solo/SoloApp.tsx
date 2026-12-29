import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, FileUp, Trash2 } from 'lucide-react';
import { ImportError, parseZip } from '../import/mynfp';
import type { NfpCycle, NfpData } from '../import/mynfp';
import { cycleStats, dataAge, localToday } from '../import/stats';
import {
  fertileRange, fertileWindow, isFertile, lastCycleDay, periodEnd, phaseOf, phaseSummaries,
} from '../import/phases';
import type { PhaseSummary } from '../import/phases';
import { addDays } from '../import/stats';
import { currentLikely, forecast } from '../import/forecast';
import type { Forecast } from '../import/forecast';
import { useNfpStore } from '../store/nfpStore';
import { ForecastView } from './ForecastView';
import { CycleChart } from './CycleChart';
import { PHASE_NAME, PHASE_TEXT } from './phaseText';
import { dateDay, dateLong, dateMedium, dateShort, plural, temp } from './format';

type Notice = { kind: 'ok' | 'error'; text: string };

function useImport() {
  const { data, setData, clear } = useNfpStore();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<NfpData | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = (next: NfpData) => {
    setPending(null);
    try {
      setData(next);
    } catch {
      setNotice({ kind: 'error', text: 'Der Browser konnte die Daten nicht speichern. Nach dem Schließen musst du sie neu importieren.' });
      return;
    }
    void navigator.storage?.persist?.();
    const skipped = next.skippedRows ? ` ${plural(next.skippedRows, 'Zeile war', 'Zeilen waren')} nicht lesbar und fehlen.` : '';
    setNotice({ kind: 'ok', text: `${plural(next.dayCount, 'Tag', 'Tage')} aus ${plural(next.cycles.length, 'Zyklus', 'Zyklen')} importiert.${skipped}` });
  };

  const importFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNotice(null);
    setPending(null);
    try {
      const next = parseZip(new Uint8Array(await file.arrayBuffer()));
      // Ein älterer oder kürzerer Export ersetzt vorhandene Daten nur nach Rückfrage.
      if (data && (next.lastDay < data.lastDay || next.dayCount < data.dayCount)) setPending(next);
      else apply(next);
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof ImportError ? e.message : 'Die Datei konnte nicht gelesen werden. Bitte wähle sie noch einmal aus.' });
    } finally {
      setBusy(false);
    }
  };

  return { data, clear, notice, setNotice, pending, setPending, busy, apply, importFile };
}

function ImportButton({ onFile, busy, label }: { onFile: (f: File | undefined) => void; busy: boolean; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
      />
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}>
        <FileUp size={18} aria-hidden="true" />
        {busy ? 'Wird gelesen' : label}
      </button>
    </>
  );
}

function Summary({ data, next }: { data: NfpData; next: Forecast }) {
  const today = localToday();
  const age = dataAge(data, today);
  const current = data.cycles[data.cycles.length - 1];
  const day = lastCycleDay(current);
  const phase = phaseOf(data, current, day);
  const fertile = isFertile(current, day);
  const period = next.status === 'ok' ? next.cycles[0].period : null;
  const stats = cycleStats(data);

  return (
    <section className="summary" aria-label="Überblick">
      <h1>
        {age > 0 && 'Zuletzt '}Tag {day}
        {fertile !== null && <>, {fertile ? <mark>fruchtbar</mark> : 'nicht im fruchtbaren Fenster'}</>}
      </h1>
      <p className="lead">
        {phase ? PHASE_NAME[phase] : 'Phase offen, der Eisprung ist noch nicht bestätigt'}.{' '}
        {age === 0 ? 'Stand heute.' : `Stand ${dateMedium(data.lastDay)}, vor ${plural(age, 'Tag', 'Tagen')}.`}
        {age > 1 && ' Für heute bitte einen neuen Export importieren.'}
      </p>
      <dl>
        <div>
          <dt>Nächste Periode</dt>
          <dd>{period ? (period.from === period.to ? dateDay(period.from) : `${dateDay(period.from)} bis ${dateDay(period.to)}`) : 'Nicht vorhersagbar'}</dd>
        </div>
        {stats && (
          <div>
            <dt>Zykluslänge</dt>
            <dd>{stats.median} Tage <span>({stats.min} bis {stats.max})</span></dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function FertilePanel({ data, next }: { data: NfpData; next: Forecast }) {
  const cycle = data.cycles[data.cycles.length - 1];
  const w = fertileWindow(cycle);
  const range = fertileRange(data);
  const likely = next.status === 'ok' ? next.cycles[0].likely : null;
  const now = next.status === 'ok' && (!w || w.to === null) ? currentLikely(next) : null;
  const on = (day: number) => dateDay(addDays(cycle.start, day - 1));

  return (
    <section className="fertile" aria-labelledby="fertile-title">
      <h2 id="fertile-title">Fruchtbare Tage</h2>
      <p className="window">
        {!w && now && <><mark>{dateDay(now.from)} bis {dateDay(now.to)}</mark> <span>Prognose, noch nicht ausgewertet</span></>}
        {!w && !now && 'Für diesen Zyklus noch nicht ausgewertet'}
        {w && w.to !== null && <><mark>{on(w.from)} bis {on(w.to)}</mark> <span>Tag {w.from} bis {w.to}</span></>}
        {w && w.to === null && <><mark>Ab {on(w.from)}</mark> <span>Tag {w.from}, Ende {now ? `wahrscheinlich ${dateDay(now.to)}` : 'noch offen'}</span></>}
      </p>
      <dl>
        {range && (
          <div>
            <dt>In den letzten {range.count} ausgewerteten Zyklen</dt>
            <dd>Frühestens ab Tag {range.from}, spätestens bis Tag {range.to}</dd>
          </div>
        )}
        {likely && (
          <div>
            <dt>Im nächsten Zyklus</dt>
            <dd>Wahrscheinlich {dateDay(likely.from)} bis {dateDay(likely.to)}</dd>
          </div>
        )}
      </dl>
      <p className="small">Aus der Auswertung in myNFP, Prognosen berechnet mycycle. Nicht zur Verhütung verwenden.</p>
    </section>
  );
}

function OwnValues({ s }: { s: PhaseSummary }) {
  const signs = [
    s.breastDays && `Brustsymptome an ${plural(s.breastDays, 'Tag', 'Tagen')}`,
    s.midPainDays && `Mittelschmerz an ${plural(s.midPainDays, 'Tag', 'Tagen')}`,
    s.digestionDays && `Verdauung notiert an ${plural(s.digestionDays, 'Tag', 'Tagen')}`,
  ].filter(Boolean);
  return (
    <>
      {s.temperature !== undefined && <p>Meist um {temp(s.temperature)}</p>}
      {s.sleep !== undefined && <p>Im Schnitt {s.sleep.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Stunden Schlaf</p>}
      {signs.map((t) => <p key={String(t)}>{t}</p>)}
      <p className="muted">Aus {plural(s.days, 'Tag', 'Tagen')}</p>
    </>
  );
}

function Phases({ data }: { data: NfpData }) {
  const { cycles, phases } = phaseSummaries(data);
  const current = data.cycles[data.cycles.length - 1];
  const now = phaseOf(data, current, lastCycleDay(current));
  if (!phases.length) return null;

  return (
    <section className="phases" aria-labelledby="phases-title">
      <h2 id="phases-title">Phasen und Stimmung</h2>
      <p className="intro">
        Stimmung steht nicht im Export von myNFP. Hier steht deshalb, was oft berichtet wird, daneben die eigenen Werte aus {plural(cycles, 'ausgewerteten Zyklus', 'ausgewerteten Zyklen')}.
      </p>
      {phases.map((s) => (
        <details key={s.phase} name="phase" open={s.phase === (now ?? 'menstruation')}>
          <summary>
            <span>{PHASE_NAME[s.phase]}</span>
            <span className="muted">{s.from === s.to ? `meist Tag ${s.from}` : `meist Tag ${s.from} bis ${s.to}`}</span>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <div className="phase-body">
            <div><h3>Stimmung</h3><p>{PHASE_TEXT[s.phase].mood}</p></div>
            <div><h3>Körper</h3><p>{PHASE_TEXT[s.phase].body}</p></div>
            <div><h3>Eigene Werte</h3><OwnValues s={s} /></div>
          </div>
        </details>
      ))}
      <p className="small">
        Wie stark der Zyklus auf die Stimmung wirkt, ist sehr verschieden. In einer Übersicht von 47 Studien fanden 18 keinen Zusammenhang, nur 7 sahen ein Tief allein in den Tagen vor der Periode (Romans u. a., 2012).
      </p>
    </section>
  );
}

function DayDetails({ data, cycle, selected }: { data: NfpData; cycle: NfpCycle; selected: number }) {
  const phase = phaseOf(data, cycle, selected);
  const fertile = isFertile(cycle, selected);
  const day = cycle.days.find((d) => d.cycleDay === selected);
  const mucus = day && [day.mucus, day.mucusFelt && `gefühlt ${day.mucusFelt}`, day.mucusSeen && `gesehen ${day.mucusSeen}`].filter(Boolean).join(', ');
  const rows: [string, string | undefined][] = day ? [
    ['Phase', phase ? PHASE_NAME[phase] : 'offen'],
    ['Fruchtbar', fertile === null ? 'nicht ausgewertet' : fertile ? 'ja' : 'nein, laut myNFP'],
    ['Temperatur', day.temperature !== undefined ? `${temp(day.temperature)}${day.time ? ` um ${day.time}` : ''}${day.excluded ? ' (ausgeklammert)' : ''}` : undefined],
    ['Blutung', day.bleeding],
    ['Zervixschleim', mucus || undefined],
    ['Mittelschmerz', day.midPain],
    ['Brust', day.breast],
    ['Verdauung', day.digestion],
    ['Schlaf', day.sleepHours !== undefined ? `${day.sleepHours.toLocaleString('de-DE')} Stunden` : undefined],
    ['Störfaktoren', day.disturbances],
  ] : [];
  const filled = rows.filter((r) => r[1]);

  return (
    <div className="day">
      <h3>Tag {selected}{day && <span>{dateLong(day.date)}</span>}</h3>
      {filled.length
        ? <dl>{filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        : <p>Für diesen Tag gibt es keinen Eintrag.</p>}
    </div>
  );
}

function CycleView({ data }: { data: NfpData }) {
  const last = data.cycles.length - 1;
  const [index, setIndex] = useState(last);
  const cycle = data.cycles[index];
  const [selected, setSelected] = useState(cycle.days[cycle.days.length - 1].cycleDay);
  const sheet = useRef<HTMLElement>(null);

  const show = (i: number, scroll = false) => {
    const days = data.cycles[i].days;
    setIndex(i);
    setSelected(data.cycles[i].firstHigh ?? days[days.length - 1].cycleDay);
    if (scroll) sheet.current?.scrollIntoView({ block: 'start' });
  };

  const facts = [
    cycle.firstHigh && `Erste höhere Messung an Tag ${cycle.firstHigh}`,
    cycle.coverline && `Hilfslinie bei ${temp(cycle.coverline)}`,
    cycle.mucusPeak && `Schleim-Höhepunkt an Tag ${cycle.mucusPeak}`,
  ].filter(Boolean);
  const longest = Math.max(...data.cycles.map(lastCycleDay));

  return (
    <>
      <section className="sheet" ref={sheet} aria-labelledby="sheet-title">
        <header>
          <div>
            <h2 id="sheet-title">Zyklus ab {dateMedium(cycle.start)}</h2>
            <p>{cycle.length ? `${cycle.length} Tage` : index === last ? 'Noch nicht abgeschlossen' : 'Länge unbekannt, der Folgezyklus fehlt'}</p>
          </div>
          <div className="pager">
            <button type="button" className="btn btn-icon" disabled={index === 0} onClick={() => show(index - 1)} aria-label="Vorheriger Zyklus"><ChevronLeft size={20} /></button>
            <button type="button" className="btn btn-icon" disabled={index === last} onClick={() => show(index + 1)} aria-label="Nächster Zyklus"><ChevronRight size={20} /></button>
          </div>
        </header>
        <CycleChart cycle={cycle} selected={selected} onSelect={setSelected} />
        <ul className="legend">
          <li><i className="k-fertile" />Fruchtbar</li>
          <li><i className="k-out" />Ausgeklammert</li>
          <li><i className="k-cover" />Hilfslinie</li>
          <li><i className="k-bleed" />Blutung</li>
          <li><i className="k-mucus" />Zervixschleim</li>
          <li><i className="k-peak" />Schleim-Höhepunkt</li>
        </ul>
        <DayDetails data={data} cycle={cycle} selected={selected} />
        <div className="evaluation">
          <h3>Auswertung aus myNFP</h3>
          <p>{facts.length ? `${facts.join('. ')}.` : 'Für diesen Zyklus enthält der Export keine Auswertung.'}</p>
        </div>
      </section>

      <section className="history" aria-labelledby="history-title">
        <h2 id="history-title">Alle Zyklen</h2>
        <p className="intro">Rot ist die Periode, gelb sind die fruchtbaren Tage.</p>
        <ol>
          {data.cycles.map((c, i) => {
            const len = lastCycleDay(c);
            const w = fertileWindow(c);
            return (
              <li key={c.start}>
                <button type="button" aria-current={i === index || undefined} onClick={() => show(i, true)}>
                  <span className="h-date">{dateShort(c.start)}</span>
                  <svg className="h-bar" viewBox={`0 0 ${longest} 10`} preserveAspectRatio="none" aria-hidden="true">
                    <rect className="h-all" width={len} height="10" />
                    {w && <rect className="h-fertile" x={w.from - 1} width={Math.max(0, Math.min(w.to ?? len, len) - w.from + 1)} height="10" />}
                    <rect className="h-period" width={periodEnd(c)} height="10" />
                  </svg>
                  <span className="h-len">{c.length ? `${c.length} Tage` : 'offen'}</span>
                </button>
              </li>
            );
          }).reverse()}
        </ol>
      </section>
    </>
  );
}

export default function SoloApp() {
  const { data, clear, notice, setNotice, pending, setPending, busy, apply, importFile } = useImport();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState(false);
  const next = useMemo(() => (data ? forecast(data, localToday()) : null), [data]);

  useEffect(() => {
    if (!data) document.title = 'mycycle';
    else document.title = `mycycle, Stand ${dateShort(data.lastDay)}`;
  }, [data]);

  return (
    <div
      className={dragging ? 'app is-dragging' : 'app'}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void importFile(e.dataTransfer.files[0]); }}
    >
      <header className="topbar">
        <span>mycycle</span>
        {data && <ImportButton onFile={importFile} busy={busy} label="Importieren" />}
      </header>

      <main>
        <div role="status" aria-live="polite">
          {notice && <p className={`notice notice-${notice.kind}`}>{notice.text}</p>}
        </div>

        {pending && data && (
          <div className="notice notice-ask" role="alert">
            <p>
              Dieser Export reicht bis {dateMedium(pending.lastDay)} mit {plural(pending.dayCount, 'Tag', 'Tagen')}.
              Gespeichert sind {plural(data.dayCount, 'Tag', 'Tage')} bis {dateMedium(data.lastDay)}.
            </p>
            <div>
              <button type="button" className="btn" onClick={() => setPending(null)}>Gespeicherte behalten</button>
              <button type="button" className="btn btn-danger" onClick={() => apply(pending)}>Trotzdem ersetzen</button>
            </div>
          </div>
        )}

        {data && next ? (
          <>
            <div className="top">
              <Summary data={data} next={next} />
              <FertilePanel data={data} next={next} />
            </div>
            <ForecastView data={data} forecast={next} />
            <Phases data={data} />
            <CycleView key={`${data.lastDay}-${data.dayCount}`} data={data} />
            <footer>
              <p>Die Daten liegen nur in diesem Browser. Notizen und intime Angaben werden nicht übernommen. mycycle zeigt die Auswertung aus myNFP an und eignet sich nicht zur Verhütung.</p>
              {confirmDelete ? (
                <div>
                  <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>Behalten</button>
                  <button type="button" className="btn btn-danger" onClick={() => { clear(); setConfirmDelete(false); setNotice({ kind: 'ok', text: 'Alle Daten sind von diesem Gerät gelöscht.' }); }}>Endgültig löschen</button>
                </div>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirmDelete(true)}><Trash2 size={18} aria-hidden="true" />Daten löschen</button>
              )}
            </footer>
          </>
        ) : (
          <section className="empty">
            <h1>Zyklusdaten importieren</h1>
            <p>Wähle die ZIP-Datei aus, die myNFP beim Export erstellt. Du kannst sie auch hierher ziehen.</p>
            <ImportButton onFile={importFile} busy={busy} label="ZIP auswählen" />
            <p className="small">Die Datei wird nur in diesem Browser gelesen und nirgendwohin gesendet.</p>
          </section>
        )}
      </main>
    </div>
  );
}
