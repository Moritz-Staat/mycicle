import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileUp, Trash2 } from 'lucide-react';
import { ImportError, parseZip } from '../import/mynfp';
import type { NfpCycle, NfpData } from '../import/mynfp';
import { cycleStats, dataAge, localToday, nextPeriod } from '../import/stats';
import { useNfpStore } from '../store/nfpStore';
import { CycleChart } from './CycleChart';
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

function Summary({ data }: { data: NfpData }) {
  const today = localToday();
  const age = dataAge(data, today);
  const current = data.cycles[data.cycles.length - 1];
  const lastDay = current.days[current.days.length - 1];
  const period = nextPeriod(data, today);
  const stats = cycleStats(data);

  return (
    <section className="summary" aria-label="Überblick">
      <h1>Zyklustag {lastDay.cycleDay}</h1>
      <p className="lead">
        {age === 0 ? 'Stand heute' : `Stand ${dateMedium(data.lastDay)}, vor ${plural(age, 'Tag', 'Tagen')}`}
        {age > 7 && '. Für aktuelle Werte einen neuen Export importieren.'}
      </p>
      <dl>
        <div>
          <dt>Nächste Periode</dt>
          <dd>{period ? (period.from === period.to ? dateDay(period.from) : `${dateDay(period.from)} bis ${dateDay(period.to)}`) : 'Nicht vorhersagbar'}</dd>
        </div>
        {stats && (
          <div>
            <dt>Zykluslänge</dt>
            <dd>{stats.median} Tage <span>({stats.min} bis {stats.max}, letzte {stats.count} Zyklen)</span></dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function DayDetails({ cycle, selected }: { cycle: NfpCycle; selected: number }) {
  const day = cycle.days.find((d) => d.cycleDay === selected);
  const mucus = day && [day.mucus, day.mucusFelt && `gefühlt ${day.mucusFelt}`, day.mucusSeen && `gesehen ${day.mucusSeen}`].filter(Boolean).join(', ');
  const rows: [string, string | undefined][] = day ? [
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
  const longest = Math.max(...data.cycles.map((c) => c.length ?? c.days[c.days.length - 1].cycleDay));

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
          <li><i className="k-temp" />Temperatur</li>
          <li><i className="k-out" />Ausgeklammert</li>
          <li><i className="k-cover" />Hilfslinie</li>
          <li><i className="k-high" />Hochlage</li>
          <li><i className="k-bleed" />Blutung</li>
          <li><i className="k-mucus" />Zervixschleim</li>
          <li><i className="k-peak" />Schleim-Höhepunkt</li>
        </ul>
        <DayDetails cycle={cycle} selected={selected} />
        <div className="evaluation">
          <h3>Auswertung aus myNFP</h3>
          <p>{facts.length ? `${facts.join('. ')}.` : 'Für diesen Zyklus enthält der Export keine Auswertung.'}</p>
        </div>
      </section>

      <section className="history" aria-labelledby="history-title">
        <h2 id="history-title">Alle Zyklen</h2>
        <ol>
          {data.cycles.map((c, i) => {
            const len = c.length ?? c.days[c.days.length - 1].cycleDay;
            return (
              <li key={c.start}>
                <button type="button" aria-current={i === index || undefined} onClick={() => show(i, true)}>
                  <span className="h-date">{dateShort(c.start)}</span>
                  <svg className="h-bar" viewBox={`0 0 ${longest} 10`} preserveAspectRatio="none" aria-hidden="true">
                    <rect className="h-low" width={c.firstHigh ? c.firstHigh - 1 : len} height="10" />
                    {c.firstHigh && <rect className="h-high" x={c.firstHigh - 1} width={Math.max(0, len - c.firstHigh + 1)} height="10" />}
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
        <img src="/favicon.svg" alt="" width="28" height="28" />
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

        {data ? (
          <>
            <Summary data={data} />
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
