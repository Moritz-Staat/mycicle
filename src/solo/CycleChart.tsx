import { useEffect, useRef, useState } from 'react';
import type { NfpCycle, NfpDay } from '../import/mynfp';
import { fertileWindow } from '../import/phases';
import { temp } from './format';

interface Props {
  cycle: NfpCycle;
  selected: number;
  onSelect: (cycleDay: number) => void;
}

const LEFT = 40;
const RIGHT = 8;
const TOP = 12;
const PLOT = 210;
const BLEED_Y = TOP + PLOT + 14;
const MUCUS_Y = BLEED_Y + 26;
const AXIS_Y = MUCUS_Y + 40;
const HEIGHT = AXIS_Y + 8;

const BLEED_HEIGHT: Record<string, number> = { Schmierblutung: 5, leicht: 10, normal: 15, stark: 20 };
const MUCUS_LEVEL: Record<string, number> = { t: 0.15, 'ø': 0.25, f: 0.45, S: 0.7, 'S+': 1 };

function describe(day: NfpDay | undefined, n: number) {
  if (!day) return `Zyklustag ${n}, kein Eintrag`;
  return [
    `Zyklustag ${n}`,
    day.temperature !== undefined ? temp(day.temperature) + (day.excluded ? ' ausgeklammert' : '') : 'keine Temperatur',
    day.bleeding && `Blutung ${day.bleeding}`,
    day.mucus && `Zervixschleim ${day.mucus}`,
  ].filter(Boolean).join(', ');
}

export function CycleChart({ cycle, selected, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(343);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byDay = new Map(cycle.days.map((d) => [d.cycleDay, d]));
  const count = Math.max(cycle.length ?? 0, cycle.days[cycle.days.length - 1].cycleDay, 20);
  const col = (width - LEFT - RIGHT) / count;
  const x = (n: number) => LEFT + (n - 0.5) * col;

  const fertile = fertileWindow(cycle);
  // Ohne ausgewertetes Ende reicht die Markierung bis zum letzten Eintrag.
  const fertileEnd = Math.min(fertile?.to ?? count, cycle.length ?? cycle.days[cycle.days.length - 1].cycleDay);

  const measured = cycle.days.filter((d) => d.temperature !== undefined);
  const values = [...measured.map((d) => d.temperature!), ...(cycle.coverline ? [cycle.coverline] : [])];
  const lo = values.length ? Math.floor((Math.min(...values) - 0.05) * 10) / 10 : 36;
  const hi = values.length ? Math.max(Math.ceil((Math.max(...values) + 0.05) * 10) / 10, lo + 0.6) : 37;
  const y = (t: number) => TOP + PLOT - ((t - lo) / (hi - lo)) * PLOT;

  const steps = Math.round((hi - lo) * 10);
  const every = steps > 8 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(steps / every) + 1 }, (_, i) => lo + (i * every) / 10);
  const labelEvery = col < 15 ? 5 : col < 22 ? 2 : 1;

  // Nur direkt aufeinanderfolgende, nicht ausgeklammerte Messungen werden verbunden.
  const curve = measured.filter((d) => !d.excluded);
  const path = curve
    .map((d, i) => `${i > 0 && curve[i - 1].cycleDay === d.cycleDay - 1 ? 'L' : 'M'}${x(d.cycleDay).toFixed(1)} ${y(d.temperature!).toFixed(1)}`)
    .join('');

  const pick = (clientX: number) => {
    const left = ref.current!.getBoundingClientRect().left;
    onSelect(Math.min(count, Math.max(1, Math.ceil((clientX - left - LEFT) / col))));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const to = { ArrowRight: selected + 1, ArrowLeft: selected - 1, Home: 1, End: count }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onSelect(Math.min(count, Math.max(1, to)));
  };

  return (
    <div
      ref={ref}
      className="chart"
      role="slider"
      tabIndex={0}
      aria-label="Zyklustag auswählen"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={selected}
      aria-valuetext={describe(byDay.get(selected), selected)}
      onKeyDown={onKey}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e.clientX); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e.clientX); }}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {fertile && (
          <rect className="c-fertile" x={x(fertile.from) - col / 2} y={TOP} width={Math.max(0, fertileEnd - fertile.from + 1) * col} height={PLOT} />
        )}
        {Array.from({ length: count + 1 }, (_, i) => (
          <line key={i} className="c-grid" x1={LEFT + i * col} x2={LEFT + i * col} y1={TOP} y2={TOP + PLOT} />
        ))}
        <line className="c-selected" x1={x(selected)} x2={x(selected)} y1={TOP - 6} y2={AXIS_Y - 14} />

        {ticks.map((t) => (
          <g key={t.toFixed(1)}>
            <line className="c-grid" x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} />
            <text className="c-label" x={LEFT - 8} y={y(t) + 4} textAnchor="end">{t.toFixed(1).replace('.', ',')}</text>
          </g>
        ))}

        {cycle.coverline && <line className="c-cover" x1={LEFT} x2={width - RIGHT} y1={y(cycle.coverline)} y2={y(cycle.coverline)} />}
        <path className="c-curve" d={path} />
        {measured.map((d) => (
          <circle
            key={d.date}
            className={d.excluded ? 'c-dot c-dot-out' : 'c-dot'}
            cx={x(d.cycleDay)}
            cy={y(d.temperature!)}
            r={d.cycleDay === selected ? 5 : Math.min(3.5, col / 3)}
          />
        ))}

        {cycle.days.map((d) => {
          const w = Math.max(3, col - 2);
          const bleed = d.bleeding ? BLEED_HEIGHT[d.bleeding] ?? 10 : 0;
          return (
            <g key={d.date}>
              {bleed > 0 && <rect className="c-bleed" x={x(d.cycleDay) - w / 2} y={BLEED_Y + 20 - bleed} width={w} height={bleed} rx={2} />}
              {d.mucus && (
                <rect className="c-mucus" style={{ opacity: MUCUS_LEVEL[d.mucus] ?? 0.4 }} x={x(d.cycleDay) - w / 2} y={MUCUS_Y} width={w} height={18} rx={2} />
              )}
            </g>
          );
        })}
        {cycle.mucusPeak && <path className="c-peak" d={`M${x(cycle.mucusPeak) - 4} ${MUCUS_Y + 26}h8l-4 -5z`} />}

        {Array.from({ length: count }, (_, i) => i + 1)
          .filter((n) => n === 1 || n % labelEvery === 0)
          .map((n) => <text key={n} className="c-label" x={x(n)} y={AXIS_Y} textAnchor="middle" data-on={n === selected || undefined}>{n}</text>)}
      </svg>
    </div>
  );
}
