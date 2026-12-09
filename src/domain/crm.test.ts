import { describe, expect, it } from 'vitest';
import { bucketTasks, buildIndex, estSilencieuse, filterAssociations, filtersFromParams, filtersToParams, defaultFilters, initials } from './crm';
import { changeEtape, createAssociation, deleteAssociation, deleteContact, exportContactData, saveContact, saveEchange } from './actions';
import { applyOps } from '../data/ops';
import { emptyDataset, type Association, type Dataset, type Tache } from '../data/schema';
import { addDays, daysBetween, relativeDay } from '../lib/dates';

const T = '2026-11-01T10:00:00.000Z';
const TODAY = '2026-12-09';

const asso = (id: string, nom: string, extra: Partial<Association> = {}): Association => ({
  id,
  nom,
  etape: 'contacte',
  createdAt: T,
  updatedAt: T,
  ...extra,
});

function sample(): Dataset {
  return {
    ...emptyDataset([{ id: 'm1', nom: 'Clément' }, { id: 'm2', nom: 'Sam' }]),
    associations: [
      asso('a', 'Club de Judo', { ville: 'Lyon', secteur: 'Sport', responsableId: 'm1' }),
      asso('b', 'Théâtre des Éclats', { ville: 'Villeurbanne', secteur: 'Culture', etape: 'rdv', updatedAt: '2026-12-01T00:00:00Z' }),
      asso('c', 'Restos solidaires', { etape: 'client' }),
    ],
    contacts: [{ id: 'k1', associationId: 'a', nom: 'Marie Durand', email: 'marie@judo.fr', createdAt: T, updatedAt: T }],
    echanges: [
      { id: 'e1', associationId: 'a', date: '2026-12-05T14:00', type: 'appel', resume: 'Intéressée', createdAt: T, updatedAt: T, contactId: 'k1' },
      { id: 'e2', associationId: 'a', date: '2026-11-20T09:00', type: 'email', resume: 'Premier mail', createdAt: T, updatedAt: T },
    ],
  };
}

describe('recherche et filtres', () => {
  it('cherche sans accents dans le nom, la ville et les contacts', () => {
    const d = sample();
    const idx = buildIndex(d);
    const ids = (q: string) => filterAssociations(d, idx, { ...defaultFilters, q }, TODAY).map((a) => a.id);
    expect(ids('eclats')).toEqual(['b']);
    expect(ids('durand')).toEqual(['a']);
    expect(ids('judo lyon')).toEqual(['a']);
    expect(ids('judo nantes')).toEqual([]);
  });

  it('filtre par étape, secteur, responsable', () => {
    const d = sample();
    const idx = buildIndex(d);
    expect(filterAssociations(d, idx, { ...defaultFilters, etapes: ['rdv', 'client'] }, TODAY).map((a) => a.id).sort()).toEqual(['b', 'c']);
    expect(filterAssociations(d, idx, { ...defaultFilters, secteur: 'Sport' }, TODAY).map((a) => a.id)).toEqual(['a']);
    expect(filterAssociations(d, idx, { ...defaultFilters, responsable: 'aucun' }, TODAY).map((a) => a.id).sort()).toEqual(['b', 'c']);
  });

  it('« sans nouvelles » ne retient que les associations en cours', () => {
    const d = sample();
    const idx = buildIndex(d);
    expect(estSilencieuse(d.associations[0]!, idx, 30, TODAY)).toBe(false); // échange il y a 4 j
    expect(estSilencieuse(d.associations[1]!, idx, 30, TODAY)).toBe(true); // créée il y a 38 j, aucun échange
    expect(estSilencieuse(d.associations[2]!, idx, 30, TODAY)).toBe(false); // client
  });

  it('les filtres font l’aller-retour par l’URL', () => {
    const f = { q: 'judo', etapes: ['rdv' as const], secteur: 'Sport', responsable: 'm1', silencieuses: 30, sort: 'nom' as const };
    expect(filtersFromParams(filtersToParams(f))).toEqual(f);
    expect(filtersFromParams(new URLSearchParams('etapes=bidon&tri=x'))).toEqual(defaultFilters);
  });

  it('index : dernier échange et contacts', () => {
    const idx = buildIndex(sample());
    expect(idx.dernierEchange.get('a')).toBe('2026-12-05');
    expect(idx.echanges.get('a')![0]!.id).toBe('e1');
  });
});

describe('relances', () => {
  it('répartit en retard / aujourd’hui / semaine / plus tard, sans les faites', () => {
    const t = (id: string, echeance: string, faite = false): Tache => ({ id, associationId: 'a', titre: id, echeance, faite, createdAt: T, updatedAt: T });
    const b = bucketTasks([t('1', '2026-12-01'), t('2', TODAY), t('3', '2026-12-12'), t('4', '2027-01-20'), t('5', '2026-12-02', true)], TODAY);
    expect(b.enRetard.map((x) => x.id)).toEqual(['1']);
    expect(b.aujourdhui.map((x) => x.id)).toEqual(['2']);
    expect(b.semaine.map((x) => x.id)).toEqual(['3']);
    expect(b.plusTard.map((x) => x.id)).toEqual(['4']);
  });
});

describe('actions', () => {
  it('l’historique des étapes est tenu à jour', () => {
    let d = emptyDataset();
    const { id, ops } = createAssociation({ nom: 'Judo', etape: 'a_contacter' }, 'm1');
    d = applyOps(d, ops);
    d = applyOps(d, changeEtape(d.associations[0]!, 'perdu', 'm2', 'Trop cher'));
    const a = d.associations.find((x) => x.id === id)!;
    expect(a.etape).toBe('perdu');
    expect(a.motifPerte).toBe('Trop cher');
    expect(a.historiqueEtapes!.map((h) => h.etape)).toEqual(['a_contacter', 'perdu']);
    d = applyOps(d, changeEtape(a, 'contacte', 'm2'));
    expect(d.associations[0]!.motifPerte).toBeUndefined();
  });

  it('un échange peut faire avancer l’étape et créer une relance', () => {
    let d = sample();
    d = applyOps(
      d,
      saveEchange(d, { associationId: 'b', date: '2026-12-09T10:00', type: 'demo', resume: 'Démo OK', nouvelleEtape: 'essai', relance: { echeance: '2026-12-16', titre: 'Relancer' } }, 'm1'),
    );
    expect(d.associations.find((a) => a.id === 'b')!.etape).toBe('essai');
    expect(d.taches).toHaveLength(1);
    expect(d.echanges).toHaveLength(3);
  });

  it('supprimer une association supprime ses contacts, échanges et relances', () => {
    let d = sample();
    d = applyOps(d, saveEchange(d, { associationId: 'a', date: '2026-12-09T10:00', type: 'appel', resume: 'x', relance: { echeance: TODAY, titre: 'r' } }));
    d = applyOps(d, deleteAssociation(d, 'a'));
    expect(d.associations.map((a) => a.id)).toEqual(['b', 'c']);
    expect(d.contacts).toEqual([]);
    expect(d.echanges).toEqual([]);
    expect(d.taches).toEqual([]);
  });

  it('RGPD : export puis suppression d’un contact', () => {
    let d = sample();
    const k = d.contacts[0]!;
    const text = exportContactData(d, k);
    expect(text).toContain('marie@judo.fr');
    expect(text).toContain('Intéressée');
    d = applyOps(d, deleteContact(d, k));
    expect(d.contacts).toEqual([]);
    expect(d.echanges.find((e) => e.id === 'e1')!.contactId).toBeUndefined();
  });

  it('modifier un contact garde son id', () => {
    let d = sample();
    const k = d.contacts[0]!;
    d = applyOps(d, saveContact({ associationId: 'a', nom: 'Marie Dupont' }, k));
    expect(d.contacts).toEqual([expect.objectContaining({ id: 'k1', nom: 'Marie Dupont' })]);
  });
});

describe('dates', () => {
  it('calculs simples', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-01', '2026-12-09')).toBe(8);
    expect(relativeDay('2026-12-08', TODAY)).toBe('hier');
    expect(relativeDay('2026-12-04', TODAY)).toBe('il y a 5 j');
    expect(relativeDay('2026-12-12', TODAY)).toBe('dans 3 j');
    expect(initials('Clément Bérard')).toBe('CB');
    expect(initials('Sam')).toBe('SA');
  });
});
