import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ImportError, parseCsv, parseDate, parseExport, parseZip } from './mynfp';
import { cycleStats, dataAge } from './stats';

// Ausschließlich erfundene Werte.
const DAY_HEAD = '"Katalog";"Datum";"Zyklusnummer";"Zyklustag";"Temperatur";"ausgeklammert?";"ZS-Symbol";"Notiz";"Geschlechtsverkehr";"Schlafdauer"';
const CYC_HEAD = '"Katalog";"Zyklusnummer";"Zykluslänge";"1. Zyklustag";"1. hM";"Hilfslinie";"Unfruchtbar am Zyklusanfang bis";"Unfruchtbar ab"';
const day = (date: string, c: number, d: number, t = '36,45', ex = '', extra = '"S+";"";"";"7,5 "') =>
  `"K";"${date}";"${c}";"${d}";"${t}";"${ex}";${extra}`;
const DAYS = [DAY_HEAD, day('01.01.2030', 1, 1), day('02.01.2030', 1, 2, '36,90', 'ja'), day('29.01.2030', 2, 1), day('28.02.2030', 3, 1), day('28.03.2030', 4, 1)].join('\n');
const CYCLES = [CYC_HEAD, '"K";"4";"1";"28.03.2030";"";""', '"K";"1";"28";"01.01.2030";"17";"36,55";"5";"19"', '"K";"2";"30";"29.01.2030";"";""', '"K";"3";"28";"28.02.2030";"";""'].join('\n');

describe('CSV und Datum', () => {
  it('liest Anführungszeichen, Semikolons und Umbrüche in Feldern', () => {
    expect(parseCsv('"a";"b"\r\n"x;""y""\nz";"2"\n')).toEqual([{ a: 'x;"y"\nz', b: '2' }]);
  });
  it('lehnt unmögliche Daten ab', () => {
    expect(parseDate('29.02.2028')).toBe('2028-02-29');
    expect(parseDate('29.02.2030')).toBeUndefined();
    expect(parseDate('2030-01-01')).toBeUndefined();
  });
});

describe('Import', () => {
  const data = parseExport(DAYS, CYCLES);
  it('ordnet Zyklen und berechnet Längen, der letzte bleibt offen', () => {
    expect(data.cycles.map((c) => [c.number, c.length])).toEqual([[1, 28], [2, 30], [3, 28], [4, undefined]]);
    expect(data).toMatchObject({ firstDay: '2030-01-01', lastDay: '2030-03-28', dayCount: 5, skippedRows: 0 });
  });
  it('übernimmt Werte und die Auswertung aus myNFP', () => {
    expect(data.cycles[0]).toMatchObject({ firstHigh: 17, coverline: 36.55 });
    expect(data.cycles[0].days[1]).toMatchObject({ temperature: 36.9, excluded: true, mucus: 'S+', sleepHours: 7.5 });
  });
  it('liest die fruchtbaren Tage aus altem und neuem Exportformat gleich', () => {
    const renamed = CYCLES.replace('Unfruchtbar am Zyklusanfang bis', 'Fruchtbar ab').replace('Unfruchtbar ab', 'Fruchtbar bis (abends)').replace('"5";"19"', '"6";"19"');
    expect(data.cycles[0]).toMatchObject({ infertileUntil: 5, infertileFrom: 19 });
    expect(parseExport(DAYS, renamed)).toEqual(data);
  });
  it('meldet fehlende Spalten für die fruchtbaren Tage', () => {
    expect(() => parseExport(DAYS, CYCLES.replace('Unfruchtbar ab', 'Neuer Name'))).toThrow(/Unfruchtbar ab/);
  });
  it('übernimmt keine Notizen und nichts Intimes', () => {
    const d = parseExport([DAY_HEAD, day('01.01.2030', 1, 1, '36,45', '', '"S";"GEHEIM";"GEHEIM";""')].join('\n'), CYCLES);
    expect(JSON.stringify(d)).not.toContain('GEHEIM');
  });
  it('zählt unlesbare Zeilen und verwirft unplausible Temperaturen', () => {
    const d = parseExport([DAYS, day('99.99.2030', 1, 3), day('03.01.2030', 1, 3, '3,65')].join('\n'), CYCLES);
    expect(d.skippedRows).toBe(1);
    expect(d.cycles[0].days[2].temperature).toBeUndefined();
  });
  it('gibt einer Lücke zwischen Zyklen keine Länge', () => {
    const d = parseExport(DAYS, CYCLES.split('\n').filter((l) => !l.startsWith('"K";"2"')).join('\n'));
    expect(d.cycles.find((c) => c.number === 1)?.length).toBeUndefined();
  });
  it('liest die ZIP auch aus einem Unterordner', () => {
    const zip = zipSync({ 'x/Tagesdaten.csv': strToU8(DAYS), 'x/Zyklen.csv': strToU8(CYCLES), 'x/Backup.json': strToU8('{}') });
    expect(parseZip(zip).dayCount).toBe(5);
  });
  it('meldet falsche Dateien verständlich', () => {
    expect(() => parseZip(strToU8('kein zip'))).toThrow(ImportError);
    expect(() => parseZip(zipSync({ 'Tagesdaten.csv': strToU8(DAYS) }))).toThrow(/Zyklen.csv fehlt/);
    expect(() => parseExport('"Datum"\n"01.01.2030"', CYCLES)).toThrow(/fehlen Spalten/);
  });
});

describe('Statistik', () => {
  const data = parseExport(DAYS, CYCLES);
  it('nutzt nur abgeschlossene Zyklen', () => {
    expect(cycleStats(data)).toEqual({ count: 3, median: 28, min: 28, max: 30 });
  });
  it('misst das Alter der Daten', () => expect(dataAge(data, '2030-04-01')).toBe(4));
});
