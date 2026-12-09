import { describe, expect, it } from 'vitest';
import { emptyDataset, type Association, type Dataset, type Echange } from '../data/schema';
import { echangesParSemaine, entonnoir, evolution, kpis, motifsPerte, origines, periodRange, pipelineActuel, statsEquipe, weekStart } from './stats';

const TODAY = '2026-12-09'; // un mercredi
const team = [
  { id: 'm1', nom: 'Clément' },
  { id: 'm2', nom: 'Sam' },
];
const iso = (day: string) => `${day}T10:00:00.000Z`;

function asso(id: string, created: string, steps: [string, string][], extra: Partial<Association> = {}): Association {
  const historique = steps.map(([etape, day]) => ({ etape: etape as Association['etape'], date: iso(day), par: 'm1' }));
  return {
    id,
    nom: id,
    etape: historique.at(-1)!.etape,
    createdAt: iso(created),
    updatedAt: iso(steps.at(-1)![1]),
    historiqueEtapes: historique,
    responsableId: 'm1',
    ...extra,
  };
}

const echange = (id: string, day: string, auteurId: string): Echange => ({ id, associationId: 'a', date: `${day}T09:00`, type: 'appel', resume: '', auteurId, createdAt: iso(day), updatedAt: iso(day) });

function sample(): Dataset {
  return {
    ...emptyDataset(team),
    associations: [
      // Signée en 30 jours, ce mois-ci
      asso('client-recent', '2026-11-01', [['a_contacter', '2026-11-01'], ['contacte', '2026-11-05'], ['rdv', '2026-11-15'], ['client', '2026-12-01']], { source: 'Salon' }),
      // Signée il y a longtemps
      asso('client-ancien', '2026-01-10', [['a_contacter', '2026-01-10'], ['client', '2026-03-01']], { responsableId: 'm2' }),
      // Perdue ce mois-ci après une démo
      asso('perdue', '2026-10-01', [['a_contacter', '2026-10-01'], ['rdv', '2026-10-20'], ['perdu', '2026-12-03']], { motifPerte: 'Trop cher', source: 'Salon' }),
      // En cours
      asso('en-cours', '2026-12-02', [['a_contacter', '2026-12-02'], ['contacte', '2026-12-04']]),
      asso('a-contacter', '2026-12-05', [['a_contacter', '2026-12-05']], { responsableId: undefined }),
    ],
    echanges: [echange('e1', '2026-12-08', 'm1'), echange('e2', '2026-12-07', 'm2'), echange('e3', '2026-12-01', 'm1'), echange('e4', '2026-10-15', 'm1')],
    taches: [
      { id: 't1', associationId: 'en-cours', titre: 'r', echeance: '2026-12-01', assigneId: 'm2', createdAt: iso('2026-11-20'), updatedAt: iso('2026-11-20') },
      { id: 't2', associationId: 'en-cours', titre: 'r', echeance: '2026-12-05', assigneId: 'm1', faite: true, faiteLe: '2026-12-05', faitePar: 'm1', createdAt: iso('2026-11-20'), updatedAt: iso('2026-12-05') },
    ],
  };
}

describe('période', () => {
  it('30 jours glissants et la période précédente', () => {
    expect(periodRange('30j', TODAY)).toEqual({ from: '2026-11-10', to: TODAY, prev: { from: '2026-10-11', to: '2026-11-09' } });
    expect(periodRange('tout', TODAY)).toEqual({ to: TODAY });
  });
  it('semaine commençant le lundi', () => {
    expect(weekStart('2026-12-09')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
  });
});

describe('indicateurs', () => {
  it('sur 30 jours', () => {
    const k = kpis(sample(), periodRange('30j', TODAY));
    expect(k.enCours).toBe(1);
    expect(k.aContacter).toBe(1);
    expect(k.signes).toBe(1);
    expect(k.fermees).toBe(2);
    expect(k.tauxSignature).toBe(0.5);
    expect(k.delaiSignature).toBe(30);
    expect(k.echanges).toBe(3);
    expect(k.nouvelles).toBe(2);
  });

  it('filtré sur un membre', () => {
    const k = kpis(sample(), periodRange('tout', TODAY), 'm2');
    expect(k.signes).toBe(1);
    expect(k.echanges).toBe(1);
    expect(k.delaiSignature).toBe(50);
  });

  it('pas de taux sans association fermée', () => {
    expect(kpis(emptyDataset(), periodRange('30j', TODAY)).tauxSignature).toBeUndefined();
  });

  it('évolution', () => {
    expect(evolution(15, 10)).toBe(50);
    expect(evolution(5, 0)).toBeUndefined();
  });
});

describe('pipeline et entonnoir', () => {
  it('compte par étape actuelle', () => {
    const p = pipelineActuel(sample());
    expect(p.find((x) => x.etape === 'client')!.n).toBe(2);
    expect(p.find((x) => x.etape === 'perdu')!.n).toBe(1);
  });

  it('une association perdue compte pour les étapes franchies', () => {
    const f = entonnoir(sample());
    const n = Object.fromEntries(f.map((x) => [x.etape, x.n]));
    expect(n).toEqual({ a_contacter: 5, contacte: 4, rdv: 3, essai: 2, negociation: 2, client: 2 });
    expect(f.at(-1)!.part).toBe(0.4);
  });
});

describe('échanges par semaine', () => {
  it('répartit par semaine et par membre', () => {
    const w = echangesParSemaine(sample(), 4, TODAY);
    expect(w.map((b) => b.week)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
    expect(w[3]).toMatchObject({ total: 2, parMembre: { m1: 1, m2: 1 } });
    expect(w[2]).toMatchObject({ total: 1, parMembre: { m1: 1 } });
    expect(w[0]!.total).toBe(0);
  });
});

describe('équipe, pertes, origines', () => {
  it('statistiques par membre', () => {
    const s = statsEquipe(sample(), periodRange('30j', TODAY), TODAY);
    expect(s.find((x) => x.id === 'm1')).toMatchObject({ echanges: 2, relancesFaites: 1, relancesEnRetard: 0, signes: 1, suivies: 1 });
    expect(s.find((x) => x.id === 'm2')).toMatchObject({ echanges: 1, relancesEnRetard: 1, signes: 0 });
  });

  it('motifs de perte et origines', () => {
    const p = periodRange('tout', TODAY);
    expect(motifsPerte(sample(), p)).toEqual([{ motif: 'Trop cher', n: 1 }]);
    expect(origines(sample(), p)[0]).toEqual({ source: 'Non précisée', n: 3, clients: 1 });
    expect(origines(sample(), p).find((o) => o.source === 'Salon')).toEqual({ source: 'Salon', n: 2, clients: 1 });
  });
});
