import { beforeEach, describe, expect, it } from 'vitest';
import { CrmStore, DATA_PATH, NoDataFileError, createDataFile } from './crmStore';
import { FakeGithub } from './github/fakeGithub';
import { GithubApi, verifyConnection, writeAccessProblem } from './github/api';
import { MemoryKV } from '../lib/kv';
import { decryptText, deriveKey, encryptText, randomSalt, unlock, WrongPassphraseError, type TeamKey } from '../lib/crypto';
import { SCHEMA_VERSION, emptyDataset, type Association, type Dataset } from './schema';
import { applyOps, del, patch, put } from './ops';

const T = '2026-12-01T10:00:00.000Z';
const config = { owner: 'equipe', repo: 'prospection-assos', branch: 'main', token: 'github_pat_test' };

const asso = (id: string, nom: string, extra: Partial<Association> = {}): Association => ({
  id,
  nom,
  etape: 'a_contacter',
  createdAt: T,
  updatedAt: T,
  ...extra,
});

let gh: FakeGithub;
let key: TeamKey;

const api = () => new GithubApi(config, gh.fetch);
const makeStore = (kv = new MemoryKV(), k = key) => new CrmStore(config, k, { kv, fetchFn: gh.fetch, flushDelayMs: 60_000 });
async function remoteData(k = key): Promise<Dataset> {
  return JSON.parse(await decryptText(gh.getText(DATA_PATH)!, k)) as Dataset;
}

beforeEach(async () => {
  gh = new FakeGithub();
  key = await deriveKey('une phrase de passe solide', randomSalt(), 1000);
});

describe('chiffrement', () => {
  it('aller-retour, et le fichier ne contient rien en clair', async () => {
    const text = await encryptText('{"nom":"Club de judo de Lyon"}', key);
    expect(text).not.toContain('judo');
    expect(await decryptText(text, key)).toBe('{"nom":"Club de judo de Lyon"}');
  });

  it('refuse une mauvaise phrase de passe', async () => {
    const text = await encryptText('secret', key);
    await expect(unlock(text, 'autre chose')).rejects.toBeInstanceOf(WrongPassphraseError);
    const ok = await unlock(text, 'une phrase de passe solide');
    expect(ok.plain).toBe('secret');
  });

  it('chaque écriture utilise un IV différent', async () => {
    const a = JSON.parse(await encryptText('x', key));
    const b = JSON.parse(await encryptText('x', key));
    expect(a.iv).not.toBe(b.iv);
    expect(a.kdf.salt).toBe(b.kdf.salt);
  });
});

describe('ops', () => {
  it('put, patch au niveau du champ, del', () => {
    let d = emptyDataset();
    d = applyOps(d, [put('associations', asso('a', 'Judo')), put('associations', asso('b', 'Théâtre'))]);
    d = applyOps(d, [patch('associations', 'a', { ville: 'Lyon' }), patch('associations', 'a', { etape: 'contacte' })]);
    expect(d.associations[0]).toMatchObject({ nom: 'Judo', ville: 'Lyon', etape: 'contacte' });
    d = applyOps(d, [patch('associations', 'a', { ville: undefined })]);
    expect(d.associations[0]!.ville).toBeUndefined();
    d = applyOps(d, [del('associations', 'b'), patch('associations', 'b', { nom: 'fantôme' })]);
    expect(d.associations.map((a) => a.id)).toEqual(['a']);
  });

  it('ne modifie pas le jeu de données d’origine', () => {
    const d = emptyDataset();
    applyOps(d, [put('associations', asso('a', 'Judo'))]);
    expect(d.associations).toEqual([]);
  });
});

describe('CrmStore', () => {
  it('signale un dépôt sans fichier de données', async () => {
    await expect(makeStore().load()).rejects.toBeInstanceOf(NoDataFileError);
  });

  it('charge, modifie et envoie un commit chiffré sans nom d’association dans le message', async () => {
    await createDataFile(api(), key, emptyDataset([{ id: 'm1', nom: 'Clément' }]));
    const store = makeStore();
    await store.load();
    await store.commit([put('associations', asso('a', 'Club de judo'))]);
    expect(store.getData()!.associations).toHaveLength(1);
    expect(store.getStatus().pending).toBe(1);
    await store.flush();
    expect(store.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
    expect((await remoteData()).associations[0]!.nom).toBe('Club de judo');
    expect(gh.getText(DATA_PATH)).not.toContain('judo');
    expect(gh.commits.at(-1)).not.toContain('judo');
  });

  it('regroupe plusieurs modifications en un seul commit', async () => {
    await createDataFile(api(), key, emptyDataset());
    const store = makeStore();
    await store.load();
    await store.commit([put('associations', asso('a', 'A'))]);
    await store.commit([put('associations', asso('b', 'B'))]);
    await store.commit([patch('associations', 'a', { ville: 'Nantes' })]);
    const before = gh.commits.length;
    await store.flush();
    expect(gh.commits.length - before).toBe(1);
  });

  it('fusionne les modifications simultanées de deux collègues', async () => {
    await createDataFile(api(), key, emptyDataset());
    const alice = makeStore();
    const bob = makeStore();
    await alice.load();
    await bob.load();
    await alice.commit([put('associations', asso('a', 'Judo'))]);
    await alice.flush();
    // Bob n'a pas vu la modification d'Alice : son sha est périmé.
    await bob.commit([put('associations', asso('b', 'Chorale'))]);
    await bob.flush();
    expect(bob.getStatus().state).toBe('idle');
    expect((await remoteData()).associations.map((a) => a.nom).sort()).toEqual(['Chorale', 'Judo']);
  });

  it('deux personnes modifiant deux champs de la même fiche gardent les deux changements', async () => {
    await createDataFile(api(), key, { ...emptyDataset(), associations: [asso('a', 'Judo')] });
    const alice = makeStore();
    const bob = makeStore();
    await alice.load();
    await bob.load();
    await alice.commit([patch('associations', 'a', { ville: 'Lyon' })]);
    await alice.flush();
    await bob.commit([patch('associations', 'a', { etape: 'rdv' })]);
    await bob.flush();
    expect((await remoteData()).associations[0]).toMatchObject({ ville: 'Lyon', etape: 'rdv' });
  });

  it('hors ligne : garde les modifications et les envoie au retour du réseau, même après rechargement', async () => {
    await createDataFile(api(), key, emptyDataset());
    const kv = new MemoryKV();
    const store = makeStore(kv);
    await store.load();
    gh.offline = true;
    await store.commit([put('associations', asso('a', 'Judo'))]);
    await store.flush();
    expect(store.getStatus()).toMatchObject({ state: 'offline', pending: 1 });

    // Rechargement de la page, toujours hors ligne : cache + file d'attente.
    const reloaded = makeStore(kv);
    const data = await reloaded.load();
    expect(data.associations).toHaveLength(1);

    gh.offline = false;
    await reloaded.flush();
    expect(reloaded.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
    expect((await remoteData()).associations).toHaveLength(1);
  });

  it('la file d’attente locale est chiffrée', async () => {
    await createDataFile(api(), key, emptyDataset());
    const kv = new MemoryKV();
    const store = makeStore(kv);
    await store.load();
    gh.offline = true;
    await store.commit([put('associations', asso('a', 'Club de judo'))]);
    const raw = await kv.get<string>('queue:equipe/prospection-assos@main');
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('judo');
  });

  it('refresh récupère les modifications des collègues', async () => {
    await createDataFile(api(), key, emptyDataset());
    const alice = makeStore();
    const bob = makeStore();
    await alice.load();
    await bob.load();
    await alice.commit([put('associations', asso('a', 'Judo'))]);
    await alice.flush();
    await bob.refresh();
    expect(bob.getData()!.associations).toHaveLength(1);
  });

  it('changement de phrase de passe : les autres sont verrouillés puis se déverrouillent', async () => {
    await createDataFile(api(), key, emptyDataset());
    const alice = makeStore();
    const bob = makeStore();
    await alice.load();
    await bob.load();
    const newKey = await deriveKey('nouvelle phrase', randomSalt(), 1000);
    await alice.rotateKey(newKey);
    expect((await remoteData(newKey)).schemaVersion).toBe(SCHEMA_VERSION);

    await bob.refresh();
    expect(bob.getStatus().locked).toBe(true);
    const bobKey = await deriveKey('nouvelle phrase', newKey.salt, 1000);
    await bob.unlockWith(bobKey);
    expect(bob.getStatus()).toMatchObject({ locked: false, state: 'idle' });
  });

  it('un token sans droit d’écriture produit une erreur explicite', async () => {
    await createDataFile(api(), key, emptyDataset());
    const store = makeStore();
    await store.load();
    gh.canPush = false;
    await store.commit([put('associations', asso('a', 'Judo'))]);
    await store.flush();
    expect(store.getStatus().state).toBe('error');
    expect(store.getStatus().error).toMatch(/pas les enregistrer/);
  });

  it('la connexion refuse un token en lecture seule, même si le compte est collaborateur', async () => {
    gh.tokenCanWrite = false;
    const info = await verifyConnection(config, gh.fetch);
    expect(info).toMatchObject({ canWrite: true, tokenCanWrite: false });
    expect(writeAccessProblem(info)).toMatch(/lecture/);
    // Le test d'écriture ne touche pas au fichier de données ni à l'historique.
    expect(gh.commits).toEqual([]);

    gh.tokenCanWrite = true;
    expect(writeAccessProblem(await verifyConnection(config, gh.fetch))).toBeUndefined();
  });

  it('changer de token envoie les modifications restées en attente', async () => {
    await createDataFile(api(), key, emptyDataset());
    const store = makeStore();
    await store.load();
    gh.tokenCanWrite = false;
    await store.commit([put('associations', asso('a', 'Judo'))]);
    await store.flush();
    expect(store.getStatus()).toMatchObject({ state: 'error', pending: 1 });

    gh.tokenCanWrite = true;
    await store.useToken('ghp_nouveau');
    expect(store.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
    expect((await remoteData()).associations.map((a) => a.nom)).toEqual(['Judo']);
    expect(gh.requests.at(-1)?.method).toBe('PUT');
  });
});
