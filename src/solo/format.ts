const f = (o: Intl.DateTimeFormatOptions) => {
  const fmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...o });
  return (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`));
};
export const dateLong = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dateMedium = f({ day: 'numeric', month: 'long', year: 'numeric' });
export const dateShort = f({ day: 'numeric', month: 'short', year: 'numeric' });
export const dateDay = f({ day: 'numeric', month: 'long' });
export const temp = (n: number) => `${n.toFixed(2).replace('.', ',')} °C`;
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;
export const monthName = f({ month: 'long', year: 'numeric' });
