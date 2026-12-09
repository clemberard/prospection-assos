/** Modèles d'emails : variables {{…}} remplacées par les infos de la fiche. */
import type { Association, Contact, Member } from '../data/schema';

export const VARIABLES = [
  { key: 'prenom', label: 'Prénom du contact' },
  { key: 'contact', label: 'Nom complet du contact' },
  { key: 'association', label: 'Nom de l’association' },
  { key: 'ville', label: 'Ville' },
  { key: 'moi', label: 'Ton prénom' },
] as const;

export type TemplateVars = Partial<Record<(typeof VARIABLES)[number]['key'], string>>;

export function templateVars(asso?: Association, contact?: Contact, me?: Member): TemplateVars {
  return {
    prenom: contact?.nom.trim().split(/\s+/)[0],
    contact: contact?.nom,
    association: asso?.nom,
    ville: asso?.ville,
    moi: me?.nom,
  };
}

export function fillTemplate(text: string, vars: TemplateVars): string {
  return (
    text
      .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key as keyof TemplateVars] ?? '')
      // « Bonjour {{prenom}}, » sans contact → « Bonjour, »
      .replace(/[ \t]+([,.])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
  );
}

export function mailtoHref(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// ------------------------------------------------------------- mentions

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Membres mentionnés avec @Prénom (insensible à la casse et aux accents près). */
export function parseMentions(texte: string, team: Member[]): string[] {
  return team
    .filter((m) => new RegExp(`@${escapeRe(m.nom)}(?![\\p{L}\\p{N}])`, 'iu').test(texte))
    .map((m) => m.id);
}

/** Découpe un texte en morceaux, les mentions à part, pour les mettre en évidence. */
export function splitMentions(texte: string, team: Member[]): { text: string; memberId?: string }[] {
  if (!team.length) return [{ text: texte }];
  const names = [...team].sort((a, b) => b.nom.length - a.nom.length);
  const re = new RegExp(`@(${names.map((m) => escapeRe(m.nom)).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const parts: { text: string; memberId?: string }[] = [];
  let last = 0;
  for (const match of texte.matchAll(re)) {
    if (match.index > last) parts.push({ text: texte.slice(last, match.index) });
    const member = names.find((m) => m.nom.toLowerCase() === match[1]!.toLowerCase());
    parts.push({ text: match[0], memberId: member?.id });
    last = match.index + match[0].length;
  }
  if (last < texte.length) parts.push({ text: texte.slice(last) });
  return parts;
}
