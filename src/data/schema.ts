import { z } from 'zod';

export const SCHEMA_VERSION = 1;

// ------------------------------------------------------------------ listes

export const ETAPES = ['a_contacter', 'contacte', 'rdv', 'essai', 'negociation', 'client', 'perdu'] as const;
export type Etape = (typeof ETAPES)[number];

export const ETAPE_LABEL: Record<Etape, string> = {
  a_contacter: 'À contacter',
  contacte: 'Contacté',
  rdv: 'RDV / démo',
  essai: 'Essai',
  negociation: 'Négociation',
  client: 'Client',
  perdu: 'Perdu',
};

/** Étapes « en cours » : on attend une suite, une relance a du sens. */
export const ETAPES_ACTIVES: readonly Etape[] = ['contacte', 'rdv', 'essai', 'negociation'];

export const SECTEURS = [
  'Sport',
  'Culture',
  'Loisirs',
  'Social / solidarité',
  'Éducation / jeunesse',
  'Santé',
  'Environnement',
  'Humanitaire',
  'Défense des droits',
  'Économie / emploi',
  'Parents d’élèves',
  'Comité des fêtes',
  'Autre',
] as const;

export const TAILLES = ['moins de 20', '20 à 100', '100 à 500', 'plus de 500'] as const;

export const SOURCES = [
  'Bouche-à-oreille',
  'Réseau perso',
  'Forum des associations',
  'Salon',
  'Annuaire / RNA',
  'Site web',
  'LinkedIn',
  'Réseaux sociaux',
  'Prise de contact entrante',
  'Autre',
] as const;

export const MOTIFS_PERTE = [
  'Pas de besoin',
  'Trop cher',
  'Déjà équipé',
  'Pas le temps',
  'Pas de réponse',
  'Fonctionnalité manquante',
  'Association dissoute',
  'Autre',
] as const;

export const ROLES = [
  'Président·e',
  'Vice-président·e',
  'Trésorier·e',
  'Secrétaire',
  'Directeur·rice',
  'Salarié·e',
  'Bénévole',
  'Autre',
] as const;

export const PREFERENCES = ['indifferent', 'email', 'telephone', 'sms'] as const;
export type Preference = (typeof PREFERENCES)[number];
export const PREFERENCE_LABEL: Record<Preference, string> = {
  indifferent: 'Indifférent',
  email: 'Email',
  telephone: 'Téléphone',
  sms: 'SMS',
};

export const TYPES_ECHANGE = ['appel', 'email', 'rdv', 'visio', 'demo', 'salon', 'sms', 'linkedin', 'courrier', 'autre'] as const;
export type TypeEchange = (typeof TYPES_ECHANGE)[number];
export const TYPE_ECHANGE_LABEL: Record<TypeEchange, string> = {
  appel: 'Appel',
  email: 'Email',
  rdv: 'RDV sur place',
  visio: 'Visio',
  demo: 'Démo',
  salon: 'Salon / forum',
  sms: 'SMS',
  linkedin: 'LinkedIn',
  courrier: 'Courrier',
  autre: 'Autre',
};
export const TYPE_ECHANGE_ICONE: Record<TypeEchange, string> = {
  appel: '📞',
  email: '✉️',
  rdv: '🤝',
  visio: '🎥',
  demo: '💻',
  salon: '🎪',
  sms: '💬',
  linkedin: '🔗',
  courrier: '📮',
  autre: '📝',
};

export const RESSENTIS = ['positif', 'neutre', 'negatif'] as const;
export type Ressenti = (typeof RESSENTIS)[number];
export const RESSENTI_LABEL: Record<Ressenti, string> = { positif: '🙂 Positif', neutre: '😐 Neutre', negatif: '🙁 Négatif' };

// ------------------------------------------------------------------ entités

const id = z.string().min(1);
const iso = z.string().min(1);
const opt = z.string().optional();

export const memberSchema = z.object({
  id,
  nom: z.string().min(1),
});
export type Member = z.infer<typeof memberSchema>;

export const changementEtapeSchema = z.object({
  etape: z.enum(ETAPES),
  date: iso,
  par: opt,
});
export type ChangementEtape = z.infer<typeof changementEtapeSchema>;

export const associationSchema = z.object({
  id,
  nom: z.string().min(1),
  sigle: opt,
  rna: opt,
  siret: opt,
  secteur: opt,
  ville: opt,
  codePostal: opt,
  taille: opt,
  siteWeb: opt,
  email: opt,
  telephone: opt,
  outilActuel: opt,
  source: opt,
  etape: z.enum(ETAPES),
  motifPerte: opt,
  responsableId: opt,
  notes: opt,
  /** RGPD : l'association a demandé à ne plus être sollicitée. */
  nePasContacter: z.boolean().optional(),
  historiqueEtapes: z.array(changementEtapeSchema).optional(),
  createdAt: iso,
  createdBy: opt,
  updatedAt: iso,
});
export type Association = z.infer<typeof associationSchema>;

export const contactSchema = z.object({
  id,
  associationId: id,
  nom: z.string().min(1),
  role: opt,
  email: opt,
  telephone: opt,
  preference: z.enum(PREFERENCES).optional(),
  principal: z.boolean().optional(),
  notes: opt,
  /** RGPD : la personne s'oppose à être recontactée. */
  nePasContacter: z.boolean().optional(),
  createdAt: iso,
  updatedAt: iso,
});
export type Contact = z.infer<typeof contactSchema>;

export const echangeSchema = z.object({
  id,
  associationId: id,
  contactId: opt,
  /** Date et heure locales : 'YYYY-MM-DDTHH:mm'. */
  date: z.string().min(10),
  type: z.enum(TYPES_ECHANGE),
  sens: z.enum(['sortant', 'entrant']).optional(),
  auteurId: opt,
  resume: z.string(),
  ressenti: z.enum(RESSENTIS).optional(),
  liens: z.array(z.string()).optional(),
  createdAt: iso,
  updatedAt: iso,
});
export type Echange = z.infer<typeof echangeSchema>;

export const tacheSchema = z.object({
  id,
  associationId: id,
  titre: z.string().min(1),
  /** 'YYYY-MM-DD' */
  echeance: z.string().length(10),
  assigneId: opt,
  faite: z.boolean().optional(),
  faiteLe: opt,
  createdAt: iso,
  createdBy: opt,
  updatedAt: iso,
});
export type Tache = z.infer<typeof tacheSchema>;

export const datasetSchema = z.object({
  schemaVersion: z.number().int(),
  team: z.array(memberSchema),
  associations: z.array(associationSchema),
  contacts: z.array(contactSchema),
  echanges: z.array(echangeSchema),
  taches: z.array(tacheSchema),
});
export type Dataset = z.infer<typeof datasetSchema>;

export type CollectionName = 'team' | 'associations' | 'contacts' | 'echanges' | 'taches';
export type RecordOf<C extends CollectionName> = Dataset[C][number];

export const COLLECTIONS: CollectionName[] = ['team', 'associations', 'contacts', 'echanges', 'taches'];

export function emptyDataset(team: Member[] = []): Dataset {
  return { schemaVersion: SCHEMA_VERSION, team, associations: [], contacts: [], echanges: [], taches: [] };
}

export class DataValidationError extends Error {
  constructor(detail: string) {
    super(`Données illisibles : ${detail}`);
    this.name = 'DataValidationError';
  }
}

export function parseDataset(value: unknown): Dataset {
  const res = datasetSchema.safeParse(value);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new DataValidationError(issue ? `${issue.path.join('.')} : ${issue.message}` : 'format inconnu');
  }
  if (res.data.schemaVersion > SCHEMA_VERSION) {
    throw new DataValidationError('les données viennent d’une version plus récente de l’application. Recharge la page.');
  }
  return res.data;
}
