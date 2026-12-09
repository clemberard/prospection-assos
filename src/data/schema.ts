import { z } from 'zod';

/**
 * Version du format des données. Une version de l'app refuse d'écrire des
 * données plus récentes qu'elle : une ancienne version encore ouverte dans un
 * onglet ne peut pas effacer les nouveautés.
 * - 1 : V1 (associations, contacts, échanges, relances)
 * - 2 : V2 (+ commentaires, modèles d'emails, retours produit, réunions)
 */
export const SCHEMA_VERSION = 2;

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
  createdBy: opt,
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
  /** Absent pour une action de réunion qui ne concerne pas une association. */
  associationId: opt,
  reunionId: opt,
  titre: z.string().min(1),
  /** 'YYYY-MM-DD' */
  echeance: z.string().length(10),
  assigneId: opt,
  faite: z.boolean().optional(),
  faiteLe: opt,
  faitePar: opt,
  createdAt: iso,
  createdBy: opt,
  updatedAt: iso,
});
export type Tache = z.infer<typeof tacheSchema>;

// ------------------------------------------------------------------ V2

/** Message de la discussion interne d'une fiche. */
export const commentaireSchema = z.object({
  id,
  associationId: id,
  auteurId: opt,
  texte: z.string().min(1),
  /** Membres mentionnés avec @Prénom. */
  mentions: z.array(z.string()).optional(),
  createdAt: iso,
  updatedAt: iso,
});
export type Commentaire = z.infer<typeof commentaireSchema>;

export const modeleSchema = z.object({
  id,
  nom: z.string().min(1),
  sujet: z.string(),
  corps: z.string(),
  createdAt: iso,
  updatedAt: iso,
});
export type Modele = z.infer<typeof modeleSchema>;

export const TYPES_RETOUR = ['besoin', 'objection', 'idee', 'bug'] as const;
export type TypeRetour = (typeof TYPES_RETOUR)[number];
export const TYPE_RETOUR_LABEL: Record<TypeRetour, string> = {
  besoin: 'Besoin',
  objection: 'Objection',
  idee: 'Idée',
  bug: 'Problème',
};

export const STATUTS_RETOUR = ['nouveau', 'prevu', 'fait', 'ecarte'] as const;
export type StatutRetour = (typeof STATUTS_RETOUR)[number];
export const STATUT_RETOUR_LABEL: Record<StatutRetour, string> = {
  nouveau: 'À étudier',
  prevu: 'Prévu',
  fait: 'Fait',
  ecarte: 'Écarté',
};

export const MODULES_ERP = [
  'Adhésions',
  'Cotisations',
  'Comptabilité',
  'Dons / reçus fiscaux',
  'Événements / billetterie',
  'Communication / emailing',
  'Bénévoles',
  'Subventions',
  'Documents',
  'Prix / offre',
  'Autre',
] as const;

/** Besoin, objection ou idée remontée par les associations, pour le produit. */
export const retourSchema = z.object({
  id,
  type: z.enum(TYPES_RETOUR),
  titre: z.string().min(1),
  details: opt,
  module: opt,
  /** Associations qui l'ont exprimé : sert à mesurer la demande. */
  associationIds: z.array(z.string()),
  importance: z.number().int().min(1).max(3).optional(),
  statut: z.enum(STATUTS_RETOUR),
  auteurId: opt,
  createdAt: iso,
  updatedAt: iso,
});
export type Retour = z.infer<typeof retourSchema>;

export const reunionSchema = z.object({
  id,
  /** 'YYYY-MM-DD' */
  date: z.string().length(10),
  titre: z.string().min(1),
  participants: z.array(z.string()),
  notes: opt,
  /** Une décision par ligne. */
  decisions: opt,
  associationIds: z.array(z.string()).optional(),
  createdAt: iso,
  createdBy: opt,
  updatedAt: iso,
});
export type Reunion = z.infer<typeof reunionSchema>;

// ------------------------------------------------------------------ jeu de données

export const datasetSchema = z.object({
  schemaVersion: z.number().int(),
  team: z.array(memberSchema),
  associations: z.array(associationSchema),
  contacts: z.array(contactSchema),
  echanges: z.array(echangeSchema),
  taches: z.array(tacheSchema),
  // V2 : absents des données V1, d'où les valeurs par défaut.
  commentaires: z.array(commentaireSchema).default([]),
  modeles: z.array(modeleSchema).default([]),
  retours: z.array(retourSchema).default([]),
  reunions: z.array(reunionSchema).default([]),
});
export type Dataset = z.output<typeof datasetSchema>;

export type CollectionName = 'team' | 'associations' | 'contacts' | 'echanges' | 'taches' | 'commentaires' | 'modeles' | 'retours' | 'reunions';
export type RecordOf<C extends CollectionName> = Dataset[C][number];

export const COLLECTIONS: CollectionName[] = ['team', 'associations', 'contacts', 'echanges', 'taches', 'commentaires', 'modeles', 'retours', 'reunions'];

const SEED_DATE = '2026-12-01T00:00:00.000Z';

/**
 * Modèles d'emails proposés au départ. Identifiants fixes : si deux membres
 * migrent les données en même temps, les modèles ne sont pas créés en double.
 */
export const MODELES_PAR_DEFAUT: Modele[] = [
  {
    id: 'modele-premier-contact',
    nom: 'Premier contact',
    sujet: 'Un outil pour simplifier la gestion de {{association}}',
    corps:
      'Bonjour {{prenom}},\n\nJe me permets de vous contacter au sujet de {{association}}. Avec deux autres développeurs, nous avons conçu un logiciel de gestion pensé pour les associations : adhésions, cotisations, comptabilité, communication avec les membres…\n\nSeriez-vous disponible pour un échange de 20 minutes afin de voir s’il pourrait vous faire gagner du temps ?\n\nBien cordialement,\n{{moi}}',
    createdAt: SEED_DATE,
    updatedAt: SEED_DATE,
  },
  {
    id: 'modele-relance',
    nom: 'Relance',
    sujet: 'Suite à mon message concernant {{association}}',
    corps:
      'Bonjour {{prenom}},\n\nJe reviens vers vous suite à mon précédent message. Je sais que la vie associative laisse peu de temps : si le sujet vous intéresse, je peux vous présenter l’outil en 20 minutes, au moment qui vous arrange.\n\nBien cordialement,\n{{moi}}',
    createdAt: SEED_DATE,
    updatedAt: SEED_DATE,
  },
  {
    id: 'modele-apres-demo',
    nom: 'Après la démo',
    sujet: 'Merci pour votre temps : récapitulatif de la démo',
    corps:
      'Bonjour {{prenom}},\n\nMerci pour notre échange d’aujourd’hui. Comme convenu, voici les points abordés :\n- \n- \n\nJe reste disponible pour répondre aux questions du bureau. Nous pouvons aussi mettre en place un essai pour {{association}}.\n\nBien cordialement,\n{{moi}}',
    createdAt: SEED_DATE,
    updatedAt: SEED_DATE,
  },
  {
    id: 'modele-remerciement',
    nom: 'Bienvenue (nouveau client)',
    sujet: 'Bienvenue, {{association}} !',
    corps:
      'Bonjour {{prenom}},\n\nNous sommes ravis de compter {{association}} parmi les utilisateurs. Je vous accompagne pour la prise en main : n’hésitez pas à me contacter à la moindre question.\n\nBien cordialement,\n{{moi}}',
    createdAt: SEED_DATE,
    updatedAt: SEED_DATE,
  },
];

export function emptyDataset(team: Member[] = []): Dataset {
  return {
    schemaVersion: SCHEMA_VERSION,
    team,
    associations: [],
    contacts: [],
    echanges: [],
    taches: [],
    commentaires: [],
    modeles: MODELES_PAR_DEFAUT,
    retours: [],
    reunions: [],
  };
}

export class DataValidationError extends Error {
  constructor(detail: string) {
    super(`Données illisibles : ${detail}`);
    this.name = 'DataValidationError';
  }
}

/** Valide les données et migre les anciennes versions vers la version courante. */
export function parseDataset(value: unknown): Dataset {
  const version = (value as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new DataValidationError('les données viennent d’une version plus récente de l’application. Recharge la page.');
  }
  const res = datasetSchema.safeParse(value);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new DataValidationError(issue ? `${issue.path.join('.')} : ${issue.message}` : 'format inconnu');
  }
  const data = res.data;
  if (data.schemaVersion < 2) {
    data.modeles = MODELES_PAR_DEFAUT;
  }
  data.schemaVersion = SCHEMA_VERSION;
  return data;
}
