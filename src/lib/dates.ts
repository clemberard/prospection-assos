const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' en heure locale. */
export function toDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DDTHH:mm' en heure locale (valeur d'un <input type="datetime-local">). */
export function toLocalDateTime(d: Date = new Date()): string {
  return `${toDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 'YYYY-MM-DD' → Date à minuit local. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

/** Nombre de jours entre deux jours 'YYYY-MM-DD' (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const dateShortFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** « 3 déc. 2026 », ou « 3 déc. » pour l'année en cours. */
export function formatDay(day: string, today = toDay()): string {
  const d = parseDay(day);
  return day.slice(0, 4) === today.slice(0, 4) ? dateShortFmt.format(d) : dateFmt.format(d);
}

export function formatDateTime(value: string, today = toDay()): string {
  const time = value.length >= 16 ? value.slice(11, 16).replace(':', 'h') : '';
  return time ? `${formatDay(value, today)} à ${time}` : formatDay(value, today);
}

export function formatLongDay(day: string): string {
  return weekdayFmt.format(parseDay(day));
}

/** « aujourd'hui », « hier », « il y a 5 j », « dans 3 j ». */
export function relativeDay(day: string, today = toDay()): string {
  const n = daysBetween(today, day.slice(0, 10));
  if (n === 0) return 'aujourd’hui';
  if (n === -1) return 'hier';
  if (n === 1) return 'demain';
  if (n < 0) {
    const ago = -n;
    if (ago < 60) return `il y a ${ago} j`;
    if (ago < 365) return `il y a ${Math.round(ago / 30)} mois`;
    return `il y a ${Math.floor(ago / 365)} an${ago >= 730 ? 's' : ''}`;
  }
  return n < 60 ? `dans ${n} j` : `dans ${Math.round(n / 30)} mois`;
}
