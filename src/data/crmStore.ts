import { GithubApi, isGithubError } from './github/api';
import { storageKey, type GithubConfig } from './github/config';
import { applyOps, serialize, type Op } from './ops';
import { parseDataset, type Dataset } from './schema';
import { decryptText, encryptText, type TeamKey } from '../lib/crypto';
import { utf8ToBase64 } from '../lib/base64';
import type { KeyValueStore } from '../lib/kv';

/** Le fichier de données, dans le dépôt du site. Chiffré : son contenu n'est lisible qu'avec la phrase de passe. */
export const DATA_PATH = 'data/crm.json';

const MAX_CONFLICT_RETRIES = 4;
const FLUSH_DELAY_MS = 800;

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  /** Nombre de modifications pas encore envoyées. */
  pending: number;
  error?: string;
  /** Date ISO de la dernière synchro réussie avec GitHub. */
  lastSync?: string;
  /** La phrase de passe a été changée par un collègue : il faut la ressaisir. */
  locked?: boolean;
}

interface CacheRecord {
  sha: string;
  text: string;
}

export interface CrmStoreOptions {
  kv: KeyValueStore;
  fetchFn?: typeof fetch;
  /** Login ou prénom ajouté aux messages de commit (jamais de données des associations). */
  author?: string;
  flushDelayMs?: number;
}

export class NoDataFileError extends Error {
  constructor() {
    super('Aucun fichier de données dans ce dépôt.');
    this.name = 'NoDataFileError';
  }
}

/** Lit le fichier chiffré brut (ou null s'il n'existe pas). Sert à l'écran de connexion. */
export async function fetchDataFile(api: GithubApi): Promise<{ sha: string; text: string } | null> {
  return api.getFile(DATA_PATH);
}

/** Crée le fichier de données. Échoue (conflit) s'il existe déjà. */
export async function createDataFile(api: GithubApi, teamKey: TeamKey, data: Dataset): Promise<void> {
  const text = await encryptText(serialize(data), teamKey);
  await api.putFile(DATA_PATH, utf8ToBase64(text), 'Création du fichier de données (chiffré)');
}

/**
 * Stockage partagé dans le dépôt GitHub du site, chiffré.
 *
 * `remote` = dernière version connue du fichier ; `queue` = nos modifications
 * pas encore envoyées. Ce qu'on affiche = remote + queue. Les envois sont
 * groupés (un commit pour plusieurs modifications rapprochées).
 */
export class CrmStore {
  private api: GithubApi;
  private config: GithubConfig;
  private readonly kv: KeyValueStore;
  private readonly key: string;
  private readonly author?: string;
  private readonly flushDelay: number;
  private readonly fetchFn?: typeof fetch;
  private teamKey: TeamKey;

  private remote?: Dataset;
  private sha?: string;
  private queue: Op[] = [];
  private view?: Dataset;
  private status: SyncStatus = { state: 'idle', pending: 0 };
  private chain: Promise<void> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;
  private readonly listeners = new Set<() => void>();

  constructor(config: GithubConfig, teamKey: TeamKey, options: CrmStoreOptions) {
    this.config = config;
    this.fetchFn = options.fetchFn;
    this.api = new GithubApi(config, options.fetchFn);
    this.kv = options.kv;
    this.key = storageKey(config);
    this.author = options.author ?? config.login;
    this.flushDelay = options.flushDelayMs ?? FLUSH_DELAY_MS;
    this.teamKey = teamKey;
  }

  private get cacheKey() {
    return `cache:${this.key}`;
  }
  private get queueKey() {
    return `queue:${this.key}`;
  }

  // ------------------------------------------------------------ abonnement

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    this.view = undefined;
    for (const l of this.listeners) l();
  }

  getData = (): Dataset | undefined => {
    if (!this.remote) return undefined;
    this.view ??= applyOps(this.remote, this.queue);
    return this.view;
  };

  getStatus = (): SyncStatus => this.status;

  private setStatus(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch, pending: this.queue.length };
    this.emit();
  }

  // --------------------------------------------------------------- lecture

  /** Charge les données : GitHub d'abord, le cache local si on est hors ligne. */
  async load(): Promise<Dataset> {
    this.queue = await this.readQueue();
    try {
      const file = await this.api.getFile(DATA_PATH);
      if (!file) throw new NoDataFileError();
      await this.acceptRemote(file);
      this.setStatus({ state: 'idle', error: undefined, lastSync: new Date().toISOString() });
    } catch (e) {
      if (!isGithubError(e, 'network')) throw e;
      const cached = await this.kv.get<CacheRecord>(this.cacheKey);
      if (!cached) throw e;
      await this.acceptRemote(cached, false);
      this.setStatus({ state: 'offline', error: e.message });
    }
    if (this.queue.length) this.scheduleFlush(0);
    return this.getData()!;
  }

  private async acceptRemote(file: CacheRecord, cache = true) {
    const data = parseDataset(JSON.parse(await decryptText(file.text, this.teamKey)));
    this.remote = data;
    this.sha = file.sha;
    if (cache) await this.kv.set(this.cacheKey, file);
    this.emit();
  }

  /** Récupère les modifications des collègues. Sans effet si rien n'a changé. */
  refresh(): Promise<void> {
    return this.enqueue(async () => {
      try {
        await this.pull();
        this.setStatus({ state: this.queue.length ? this.status.state : 'idle', error: undefined, lastSync: new Date().toISOString() });
      } catch (e) {
        this.handleError(e);
      }
      if (this.queue.length) this.scheduleFlush(0);
    });
  }

  private async pull() {
    const file = await this.api.getFile(DATA_PATH);
    if (!file) throw new NoDataFileError();
    if (file.sha === this.sha) return;
    try {
      await this.acceptRemote(file);
    } catch (e) {
      if (e instanceof Error && e.name === 'WrongPassphraseError') {
        this.setStatus({ state: 'error', locked: true, error: 'La phrase de passe a été changée par un membre de l’équipe. Saisis la nouvelle.' });
      }
      throw e;
    }
  }

  // -------------------------------------------------------------- écriture

  /** Applique des modifications tout de suite à l'affichage, et les envoie à GitHub peu après. */
  async commit(ops: Op[]): Promise<void> {
    if (!ops.length) return;
    this.queue = [...this.queue, ...ops];
    this.setStatus({});
    await this.writeQueue();
    this.scheduleFlush(this.flushDelay);
  }

  private scheduleFlush(delay: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Envoie tout ce qui est en attente. Résolu quand c'est fini (succès ou échec). */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    return this.enqueue(() => this.doFlush());
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(task, task);
    return this.chain;
  }

  private async doFlush() {
    if (!this.queue.length || !this.remote || this.status.locked) return;
    this.setStatus({ state: 'syncing' });
    for (let attempt = 0; ; attempt++) {
      const sending = this.queue.length;
      const next = applyOps(this.remote, this.queue.slice(0, sending));
      try {
        const text = await encryptText(serialize(next), this.teamKey);
        const message = `Mise à jour des données${this.author ? ` (${this.author})` : ''}`;
        const sha = await this.api.putFile(DATA_PATH, utf8ToBase64(text), message, this.sha);
        this.remote = next;
        this.sha = sha;
        // Des modifications ont pu arriver pendant l'envoi : on ne retire que celles envoyées.
        this.queue = this.queue.slice(sending);
        await Promise.all([this.kv.set(this.cacheKey, { sha, text }), this.writeQueue()]);
        this.setStatus({ state: 'idle', error: undefined, lastSync: new Date().toISOString() });
        if (this.queue.length) this.scheduleFlush(this.flushDelay);
        return;
      } catch (e) {
        if (isGithubError(e, 'conflict') && attempt < MAX_CONFLICT_RETRIES) {
          try {
            await this.pull();
          } catch (pullError) {
            this.handleError(pullError);
            return;
          }
          continue;
        }
        this.handleError(e);
        return;
      }
    }
  }

  private handleError(e: unknown) {
    if (isGithubError(e, 'network')) {
      this.setStatus({ state: 'offline', error: e.message });
      return;
    }
    if (this.status.locked) return;
    this.setStatus({ state: 'error', error: e instanceof Error ? e.message : String(e) });
  }

  /** Après un changement de phrase de passe par un collègue. */
  async unlockWith(teamKey: TeamKey): Promise<void> {
    this.teamKey = teamKey;
    this.status = { ...this.status, locked: false };
    // On vérifie la clé sur le fichier distant avant de rejouer la file.
    await this.enqueue(async () => {
      await this.pull();
      this.setStatus({ state: 'idle', error: undefined, lastSync: new Date().toISOString() });
    });
    if (this.queue.length) await this.flush();
  }

  /**
   * Remplace le token GitHub (ex. un token en lecture seule par un token qui
   * peut écrire), sans perdre les modifications en attente, puis les envoie.
   */
  async useToken(token: string): Promise<void> {
    this.config = { ...this.config, token };
    await this.enqueue(async () => {
      this.api = new GithubApi(this.config, this.fetchFn);
    });
    this.setStatus({ state: 'idle', error: undefined });
    await this.refresh();
    if (this.queue.length) await this.flush();
  }

  /** Change la phrase de passe de toute l'équipe : rechiffre le fichier avec une nouvelle clé. */
  async rotateKey(newKey: TeamKey): Promise<void> {
    await this.flush();
    if (this.queue.length) throw new Error('Des modifications n’ont pas pu être envoyées. Réessaie une fois la synchro rétablie.');
    await this.enqueue(async () => {
      await this.pull();
      const text = await encryptText(serialize(this.remote!), newKey);
      const sha = await this.api.putFile(DATA_PATH, utf8ToBase64(text), 'Changement de la phrase de passe', this.sha);
      this.teamKey = newKey;
      this.sha = sha;
      await this.kv.set(this.cacheKey, { sha, text });
      await this.writeQueue();
      this.setStatus({ state: 'idle', error: undefined, lastSync: new Date().toISOString() });
    });
  }

  /** Efface les données locales de cet appareil (cache et file d'attente). */
  async clearLocal(): Promise<void> {
    clearTimeout(this.timer);
    await Promise.all([this.kv.del(this.cacheKey), this.kv.del(this.queueKey)]);
  }

  // ------------------------------------------------- file d'attente chiffrée

  private async readQueue(): Promise<Op[]> {
    const text = await this.kv.get<string>(this.queueKey);
    if (!text) return [];
    try {
      return JSON.parse(await decryptText(text, this.teamKey)) as Op[];
    } catch {
      return [];
    }
  }

  private async writeQueue() {
    if (!this.queue.length) await this.kv.del(this.queueKey);
    else await this.kv.set(this.queueKey, await encryptText(JSON.stringify(this.queue), this.teamKey));
  }
}
