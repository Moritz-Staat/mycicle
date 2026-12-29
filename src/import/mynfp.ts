import { strFromU8, unzipSync } from 'fflate';

export interface NfpDay {
  date: string; // YYYY-MM-DD
  cycleDay: number;
  temperature?: number;
  excluded: boolean;
  time?: string;
  mucus?: string; // Symbol aus myNFP: t, ø, f, S, S+
  mucusFelt?: string;
  mucusSeen?: string;
  bleeding?: string;
  midPain?: string;
  breast?: string;
  digestion?: string;
  disturbances?: string;
  sleepHours?: number;
}

export interface NfpCycle {
  number: number;
  start: string;
  /** Länge bis zum nächsten Zyklusbeginn; undefined beim letzten, noch offenen Zyklus. */
  length?: number;
  /** Auswertung aus myNFP, jeweils als Zyklustag. */
  firstHigh?: number;
  coverline?: number;
  mucusPeak?: number;
  /** Letzter unfruchtbarer Tag am Zyklusanfang. */
  infertileUntil?: number;
  /** Tag, an dessen Abend die unfruchtbare Zeit nach dem Eisprung beginnt. */
  infertileFrom?: number;
  days: NfpDay[];
}

export interface NfpData {
  cycles: NfpCycle[]; // aufsteigend nach Beginn
  firstDay: string;
  lastDay: string;
  dayCount: number;
  skippedRows: number;
}

/** Fehler mit einer Meldung, die direkt angezeigt werden darf. */
export class ImportError extends Error {}

const MAX_ZIP_BYTES = 20 * 1024 * 1024;
const MAX_CSV_BYTES = 20 * 1024 * 1024;
const FILES = ['Tagesdaten.csv', 'Zyklen.csv'] as const;

// Notizen, Geschlechtsverkehr, Verhütungsmittel, Medikamente und Kinderwunsch
// werden absichtlich nicht übernommen.
const DAY_COLUMNS = ['Datum', 'Zyklusnummer', 'Zyklustag', 'Temperatur'];
const CYCLE_COLUMNS = ['Zyklusnummer', '1. Zyklustag', '1. hM'];
const FERTILE_COLUMNS = ['Fruchtbar ab', 'Fruchtbar bis (abends)'];
const FERTILE_COLUMNS_OLD = ['Unfruchtbar am Zyklusanfang bis', 'Unfruchtbar ab'];

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ';') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  if (!header) return [];
  return body
    .filter((r) => r.some(Boolean))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export function parseDate(value: string | undefined): string | undefined {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value ?? '');
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : undefined;
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value || !/^\d+(,\d+)?$/.test(value)) return undefined;
  return Number(value.replace(',', '.'));
}

const text = (value: string | undefined) => value || undefined;

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function requireColumns(rows: Record<string, string>[], columns: string[], file: string) {
  if (!rows.length) throw new ImportError(`${file} enthält keine Einträge.`);
  const missing = columns.filter((c) => !(c in rows[0]));
  if (missing.length) {
    throw new ImportError(`In ${file} fehlen Spalten: ${missing.join(', ')}. Vielleicht hat myNFP das Exportformat geändert.`);
  }
}

function mainCatalog(rows: Record<string, string>[]): string | undefined {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.Katalog, (counts.get(r.Katalog) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** myNFP hat die Spalten 2026 umbenannt: "Fruchtbar ab" ist der Tag nach "Unfruchtbar am Zyklusanfang bis". */
function fertileColumns(r: Record<string, string>): Pick<NfpCycle, 'infertileUntil' | 'infertileFrom'> {
  const from = parseNumber(r['Fruchtbar ab']);
  return {
    infertileUntil: from !== undefined ? from - 1 : parseNumber(r['Unfruchtbar am Zyklusanfang bis']),
    infertileFrom: parseNumber(r['Fruchtbar bis (abends)']) ?? parseNumber(r['Unfruchtbar ab']),
  };
}

export function parseExport(dayCsv: string, cycleCsv: string): NfpData {
  const dayRows = parseCsv(dayCsv);
  const cycleRows = parseCsv(cycleCsv);
  requireColumns(dayRows, DAY_COLUMNS, 'Tagesdaten.csv');
  const renamed = cycleRows.length > 0 && ('Fruchtbar ab' in cycleRows[0] || 'Fruchtbar bis (abends)' in cycleRows[0]);
  requireColumns(cycleRows, [...CYCLE_COLUMNS, ...(renamed ? FERTILE_COLUMNS : FERTILE_COLUMNS_OLD)], 'Zyklen.csv');

  const catalog = mainCatalog(dayRows);
  const cycles = new Map<number, NfpCycle>();
  let skippedRows = 0;

  for (const r of cycleRows) {
    if (r.Katalog !== catalog) continue;
    const number = parseNumber(r.Zyklusnummer);
    const start = parseDate(r['1. Zyklustag']);
    if (number === undefined || !start) { skippedRows++; continue; }
    cycles.set(number, {
      number,
      start,
      firstHigh: parseNumber(r['1. hM']),
      coverline: parseNumber(r.Hilfslinie),
      mucusPeak: parseNumber(r['Zervixschleim-Höhepunkt']),
      ...fertileColumns(r),
      days: [],
    });
  }

  for (const r of dayRows) {
    if (r.Katalog !== catalog) continue;
    const date = parseDate(r.Datum);
    const cycleDay = parseNumber(r.Zyklustag);
    const cycle = cycles.get(parseNumber(r.Zyklusnummer) ?? -1);
    if (!date || !cycleDay || !cycle) { skippedRows++; continue; }
    const temperature = parseNumber(r.Temperatur);
    cycle.days.push({
      date,
      cycleDay,
      temperature: temperature !== undefined && temperature >= 34 && temperature <= 42 ? temperature : undefined,
      excluded: r['ausgeklammert?'] === 'ja',
      time: text(r.Messuhrzeit),
      mucus: text(r['ZS-Symbol']),
      mucusFelt: text(r['ZS gefühlt']),
      mucusSeen: text(r['ZS gesehen']),
      bleeding: text(r.Blutung),
      midPain: text(r.Mittelschmerz),
      breast: text(r.Brustsymptom),
      digestion: text(r.Verdauung),
      disturbances: text(r['Störfaktoren']),
      sleepHours: parseNumber(r.Schlafdauer),
    });
  }

  const sorted = [...cycles.values()]
    .filter((c) => c.days.length)
    .sort((a, b) => a.start.localeCompare(b.start));
  if (!sorted.length) throw new ImportError('Der Export enthält keine lesbaren Zyklustage.');

  sorted.forEach((c, i) => {
    c.days.sort((a, b) => a.cycleDay - b.cycleDay);
    const next = sorted[i + 1];
    // Nur lückenlos aufeinanderfolgende Zyklen haben eine gesicherte Länge.
    if (next && next.number === c.number + 1) c.length = daysBetween(c.start, next.start);
  });

  const dates = sorted.flatMap((c) => c.days.map((d) => d.date)).sort();
  return {
    cycles: sorted,
    firstDay: dates[0],
    lastDay: dates[dates.length - 1],
    dayCount: dates.length,
    skippedRows,
  };
}

export function parseZip(bytes: Uint8Array): NfpData {
  if (bytes.length > MAX_ZIP_BYTES) throw new ImportError('Die Datei ist zu groß für einen myNFP-Export.');
  const wanted = (name: string) => FILES.find((f) => name === f || name.endsWith(`/${f}`));
  let entries: Record<string, Uint8Array>;
  try {
    // Nur die zwei CSV-Dateien werden überhaupt entpackt.
    entries = unzipSync(bytes, {
      filter: (f) => Boolean(wanted(f.name)) && f.originalSize <= MAX_CSV_BYTES,
    });
  } catch {
    throw new ImportError('Die Datei lässt sich nicht als ZIP öffnen. Bitte den Export aus myNFP unverändert auswählen.');
  }
  const read = (file: (typeof FILES)[number]) => {
    const name = Object.keys(entries).find((n) => wanted(n) === file);
    if (!name) throw new ImportError(`${file} fehlt in der ZIP. Bitte den vollständigen Export aus myNFP auswählen.`);
    return strFromU8(entries[name]);
  };
  return parseExport(read('Tagesdaten.csv'), read('Zyklen.csv'));
}
