import type { Phase } from '../import/phases';

export const PHASE_NAME: Record<Phase, string> = {
  menstruation: 'Periode',
  follicular: 'Follikelphase',
  ovulation: 'Rund um den Eisprung',
  luteal: 'Lutealphase',
};

/** Allgemeine Beschreibung, keine Aussage über die importierten Daten. */
export const PHASE_TEXT: Record<Phase, { body: string; mood: string }> = {
  menstruation: {
    body: 'Die Gebärmutterschleimhaut wird abgebaut. Östrogen und Progesteron sind niedrig.',
    mood: 'Krämpfe und Müdigkeit können auf die Laune drücken. Oft wird es nach den ersten Tagen leichter.',
  },
  follicular: {
    body: 'Ein Follikel reift heran, das Östrogen steigt. Die Temperatur bleibt niedrig.',
    mood: 'Manche fühlen sich jetzt wacher, geselliger und belastbarer.',
  },
  ovulation: {
    body: 'Das Östrogen erreicht seinen Höhepunkt. Der genaue Tag lässt sich mit der Temperatur nur schätzen.',
    mood: 'Manche haben mehr Energie und mehr Lust auf Nähe. Ein kurzer Mittelschmerz ist möglich.',
  },
  luteal: {
    body: 'Progesteron hält die Temperatur oben. Sinkt es, beginnt die nächste Periode.',
    mood: 'Zuerst oft ausgeglichen. In den letzten Tagen vor der Periode sind manche gereizter, müder oder schlafen schlechter.',
  },
};
