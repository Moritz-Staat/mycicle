import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { calendarEvents, toIcs } from '../import/calendar';
import type { Forecast } from '../import/forecast';
import { localToday } from '../import/stats';

export function CalendarExport({ forecast, cycleStart }: { forecast: Forecast & { status: 'ok' }; cycleStart: string }) {
  const [neutral, setNeutral] = useState(false);

  const save = () => {
    const today = localToday();
    const ics = toIcs(calendarEvents(forecast, cycleStart, today), new Date(), neutral);
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${neutral ? 'kalender' : 'mycycle-prognose'}-${today}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div className="calendar">
      <h3>In den Kalender übernehmen</h3>
      <p>Die Datei enthält die fruchtbaren Tage, den geschätzten Eisprung und die erwartete Periode als ganztägige Termine.</p>
      <label>
        <input type="checkbox" checked={neutral} onChange={(e) => setNeutral(e.target.checked)} />
        <span>Neutrale Titel (Gelb, Hellgelb, Punkt, Rot), falls andere den Kalender sehen</span>
      </label>
      <button type="button" className="btn" onClick={save}><CalendarPlus size={18} aria-hidden="true" />Kalenderdatei speichern</button>
      <details>
        <summary>So kommt sie in Google Kalender</summary>
        <ol>
          <li>Google Kalender am Computer öffnen und unter „Weitere Kalender“ einen neuen Kalender anlegen.</li>
          <li>In den Einstellungen „Importieren und exportieren“ wählen, die Datei und den neuen Kalender angeben.</li>
          <li>Bei einer neuen Prognose den alten Kalender löschen und die Schritte wiederholen, damit nichts doppelt steht.</li>
        </ol>
      </details>
      <p className="small">Nach dem Import liegen diese Termine bei Google, nicht mehr nur auf diesem Gerät.</p>
    </div>
  );
}
