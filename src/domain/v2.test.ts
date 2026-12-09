import { beforeEach, describe, expect, it } from 'vitest';
import { applyOps, addTo, removeFrom } from '../data/ops';
import { DataValidationError, MODELES_PAR_DEFAUT, emptyDataset, parseDataset, type Dataset } from '../data/schema';
import { CrmStore, DATA_PATH, createDataFile } from '../data/crmStore';
import { FakeGithub } from '../data/github/fakeGithub';
import { GithubApi } from '../data/github/api';
import { MemoryKV } from '../lib/kv';
import { decryptText, deriveKey, randomSalt, type TeamKey } from '../lib/crypto';
import { fillTemplate, mailtoHref, parseMentions, splitMentions, templateVars } from './templates';
import { buildActivity, unseen } from './activity';
import {
  changeEtape,
  createAssociation,
  createReunion,
  deleteAssociation,
  deleteReunion,
  linkRetour,
  saveCommentaire,
  saveRetour,
  saveTache,
  toggleTache,
} from './actions';
import { buildIndex } from './crm';

const team = [
  { id: 'm1', nom: 'Clément' },
  { id: 'm2', nom: 'Sam' },
  { id: 'm3', nom: 'Léa' },
];

function withAsso(): { data: Dataset; id: string } {
  let data = emptyDataset(team);
  const { id, ops } = createAssociation({ nom: 'Club de judo', etape: 'a_contacter', ville: 'Lyon' }, 'm1');
  data = applyOps(data, ops);
  return { data, id };
}

describe('migration V1 → V2', () => {
  const v1 = { schemaVersion: 1, team, associations: [], contacts: [], echanges: [], taches: [] };

  it('ajoute les nouvelles collections et les modèles par défaut', () => {
    const d = parseDataset(v1);
    expect(d.schemaVersion).toBe(2);
    expect(d.commentaires).toEqual([]);
    expect(d.retours).toEqual([]);
    expect(d.reunions).toEqual([]);
    expect(d.modeles.map((m) => m.id)).toEqual(MODELES_PAR_DEFAUT.map((m) => m.id));
  });

  it('ne recrée pas les modèles supprimés une fois en V2', () => {
    expect(parseDataset({ ...v1, schemaVersion: 2, modeles: [] }).modeles).toEqual([]);
  });

  it('refuse des données d’une version future, avant même de les valider', () => {
    expect(() => parseDataset({ schemaVersion: 3, autre: 'format' })).toThrow(DataValidationError);
    expect(() => parseDataset({ schemaVersion: 3, autre: 'format' })).toThrow(/plus récente/);
  });
});

describe('ops de liste', () => {
  it('addTo est idempotent, removeFrom retire', () => {
    let d = emptyDataset();
    d = applyOps(d, saveRetour({ type: 'besoin', titre: 'Reçus fiscaux', statut: 'nouveau' }).ops);
    const id = d.retours[0]!.id;
    d = applyOps(d, [addTo('retours', id, 'associationIds', 'a'), addTo('retours', id, 'associationIds', 'a'), addTo('retours', id, 'associationIds', 'b')]);
    expect(d.retours[0]!.associationIds).toEqual(['a', 'b']);
    d = applyOps(d, [removeFrom('retours', id, 'associationIds', 'a')]);
    expect(d.retours[0]!.associationIds).toEqual(['b']);
  });
});

describe('synchro : ajouts simultanés à une même liste', () => {
  let gh: FakeGithub;
  let key: TeamKey;
  beforeEach(async () => {
    gh = new FakeGithub();
    key = await deriveKey('phrase de test solide', randomSalt(), 1000);
  });

  it('deux collègues lient chacun une association au même retour : les deux restent', async () => {
    const config = { owner: 'o', repo: 'r', branch: 'main', token: 't' };
    const base = applyOps(emptyDataset(team), saveRetour({ type: 'besoin', titre: 'Billetterie', statut: 'nouveau' }).ops);
    await createDataFile(new GithubApi(config, gh.fetch), key, base);
    const make = () => new CrmStore(config, key, { kv: new MemoryKV(), fetchFn: gh.fetch, flushDelayMs: 60_000 });
    const alice = make();
    const bob = make();
    await alice.load();
    await bob.load();
    const id = base.retours[0]!.id;
    await alice.commit(linkRetour(id, 'asso-a'));
    await alice.flush();
    await bob.commit(linkRetour(id, 'asso-b'));
    await bob.flush();
    const remote = JSON.parse(await decryptText(gh.getText(DATA_PATH)!, key)) as Dataset;
    expect(remote.retours[0]!.associationIds.sort()).toEqual(['asso-a', 'asso-b']);
  });

  it('des données V1 sont migrées puis réécrites en V2', async () => {
    const config = { owner: 'o', repo: 'r', branch: 'main', token: 't' };
    const { encryptText } = await import('../lib/crypto');
    const { utf8ToBase64 } = await import('../lib/base64');
    const v1 = { schemaVersion: 1, team, associations: [], contacts: [], echanges: [], taches: [] };
    await new GithubApi(config, gh.fetch).putFile(DATA_PATH, utf8ToBase64(await encryptText(JSON.stringify(v1), key)), 'v1');
    const store = new CrmStore(config, key, { kv: new MemoryKV(), fetchFn: gh.fetch, flushDelayMs: 60_000 });
    const data = await store.load();
    expect(data.modeles.length).toBeGreaterThan(0);
    await store.commit(saveTache({ titre: 'Préparer le forum', echeance: '2026-12-20', assigneId: 'm2' }, 'm1'));
    await store.flush();
    const remote = JSON.parse(await decryptText(gh.getText(DATA_PATH)!, key)) as Dataset;
    expect(remote.schemaVersion).toBe(2);
    expect(remote.modeles.length).toBe(MODELES_PAR_DEFAUT.length);
    expect(remote.taches[0]!.associationId).toBeUndefined();
  });
});

describe('modèles d’emails', () => {
  it('remplace les variables et nettoie les trous', () => {
    const vars = templateVars(
      { id: 'a', nom: 'Théâtre des Éclats', ville: 'Lyon', etape: 'contacte', createdAt: '', updatedAt: '' },
      { id: 'k', associationId: 'a', nom: 'Marie Durand', createdAt: '', updatedAt: '' },
      team[0],
    );
    expect(fillTemplate('Bonjour {{prenom}}, de {{ moi }} pour {{association}} ({{ville}})', vars)).toBe('Bonjour Marie, de Clément pour Théâtre des Éclats (Lyon)');
    expect(fillTemplate('Bonjour {{prenom}},\nÀ bientôt', {})).toBe('Bonjour,\nÀ bientôt');
    expect(fillTemplate('{{inconnue}}ok', vars)).toBe('ok');
  });

  it('lien mailto encodé', () => {
    expect(mailtoHref('marie@eclats.fr', 'Démo & suite', 'Ligne 1\nLigne 2')).toBe('mailto:marie@eclats.fr?subject=D%C3%A9mo%20%26%20suite&body=Ligne%201%0ALigne%202');
  });
});

describe('mentions', () => {
  it('détecte @Prénom, sans faux positif sur un mot plus long', () => {
    expect(parseMentions('@sam tu peux rappeler ? cc @Léa', team).sort()).toEqual(['m2', 'm3']);
    expect(parseMentions('@Samuel', team)).toEqual([]);
    expect(parseMentions('email@sam.fr', team)).toEqual(['m2']); // limite acceptée
  });

  it('découpe le texte pour l’affichage', () => {
    expect(splitMentions('Vu avec @Sam hier', team)).toEqual([{ text: 'Vu avec ' }, { text: '@Sam', memberId: 'm2' }, { text: ' hier' }]);
  });

  it('un commentaire enregistre les mentions, sans soi-même', () => {
    const { data, id } = withAsso();
    const d = applyOps(data, saveCommentaire(data, id, '@Clément @Sam à voir', 'm1'));
    expect(d.commentaires[0]!.mentions).toEqual(['m2']);
    expect(buildIndex(d).commentaires.get(id)).toHaveLength(1);
  });
});

describe('fil d’activité', () => {
  it('reconstitue les événements, du plus récent au plus ancien', async () => {
    let { data, id } = withAsso();
    await new Promise((r) => setTimeout(r, 5));
    data = applyOps(data, changeEtape(data.associations[0]!, 'contacte', 'm2'));
    await new Promise((r) => setTimeout(r, 5));
    data = applyOps(data, saveTache({ associationId: id, titre: 'Relancer', echeance: '2026-12-15', assigneId: 'm3' }, 'm2'));
    await new Promise((r) => setTimeout(r, 5));
    data = applyOps(data, toggleTache(data.taches[0]!, 'm3'));
    const feed = buildActivity(data);
    expect(feed.map((a) => a.kind)).toEqual(['relance', 'assignation', 'etape', 'association']);
    expect(feed[1]!.pour).toEqual(['m3']);
    expect(feed[0]!.nomAssociation).toBe('Club de judo');
    expect(unseen(feed, 'm3', undefined).map((a) => a.kind)).toEqual(['assignation', 'etape', 'association']);
    expect(unseen(feed, 'm1', '2999-01-01T00:00:00Z')).toEqual([]);
  });
});

describe('suppressions en cascade', () => {
  it('supprimer une association retire ses commentaires et la délie des retours et réunions', () => {
    let { data, id } = withAsso();
    const retour = saveRetour({ type: 'besoin', titre: 'Compta', statut: 'nouveau', associationIds: [id, 'autre'] });
    const reunion = createReunion({ date: '2026-12-09', titre: 'Point', participants: ['m1'], associationIds: [id] });
    data = applyOps(data, [...retour.ops, ...reunion.ops, ...saveCommentaire(data, id, 'note', 'm1')]);
    data = applyOps(data, deleteAssociation(data, id));
    expect(data.commentaires).toEqual([]);
    expect(data.retours[0]!.associationIds).toEqual(['autre']);
    expect(data.reunions[0]!.associationIds).toEqual([]);
  });

  it('supprimer une réunion supprime ses actions', () => {
    let data = emptyDataset(team);
    const r = createReunion({ date: '2026-12-09', titre: 'Point', participants: [] });
    data = applyOps(data, [...r.ops, ...saveTache({ reunionId: r.id, titre: 'Mettre à jour la plaquette', echeance: '2026-12-12' })]);
    data = applyOps(data, deleteReunion(data, data.reunions[0]!));
    expect(data.taches).toEqual([]);
  });
});
