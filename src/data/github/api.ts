import { base64ToUtf8 } from '../../lib/base64';
import type { GithubConfig } from './config';

export type GithubErrorKind =
  | 'auth' // 401 : token invalide ou expiré
  | 'forbidden' // 403 : permissions insuffisantes
  | 'read-only' // 403/404 en écriture : le token peut lire mais pas écrire
  | 'rate-limit' // 403/429 : quota d'appels dépassé
  | 'not-found' // 404 : repo, branche ou fichier introuvable
  | 'conflict' // 409/422 : sha périmé
  | 'invalid' // 422 : requête refusée pour une autre raison
  | 'network' // pas de réseau
  | 'server'; // 5xx

const messages: Record<GithubErrorKind, string> = {
  auth: 'Token GitHub invalide ou expiré. Mets-le à jour dans Réglages.',
  forbidden: 'Accès refusé : le token n’a pas la permission « Contents : Read and write » sur ce repo.',
  'rate-limit': 'Limite d’appels à l’API GitHub atteinte. Réessaie dans quelques minutes.',
  'read-only':
    'Ton token GitHub peut lire les données mais pas les enregistrer : tes modifications restent sur cet appareil. Crée un token classique (portée « public_repo ») et colle-le dans Réglages → Token GitHub.',
  'not-found': 'Repo introuvable, ou le token n’y a pas accès.',
  conflict: 'Conflit : le fichier a été modifié ailleurs entre-temps.',
  invalid: 'GitHub a refusé la requête.',
  network: 'Pas de connexion à GitHub (hors ligne ?). Les modifications seront envoyées plus tard.',
  server: 'GitHub ne répond pas correctement. Réessaie plus tard.',
};

export class GithubError extends Error {
  readonly kind: GithubErrorKind;
  readonly status?: number;

  constructor(kind: GithubErrorKind, status?: number, detail?: string) {
    super(detail ? `${messages[kind]} (${detail})` : messages[kind]);
    this.name = 'GithubError';
    this.kind = kind;
    this.status = status;
  }
}

export const isGithubError = (e: unknown, kind?: GithubErrorKind): e is GithubError =>
  e instanceof GithubError && (kind === undefined || e.kind === kind);

export interface RemoteFile {
  sha: string;
  text: string;
}

type FetchFn = typeof fetch;

const API = 'https://api.github.com';

/** Client minimal de l'API GitHub (Contents API). */
export class GithubApi {
  private readonly config: Pick<GithubConfig, 'owner' | 'repo' | 'branch' | 'token'>;
  private readonly fetchFn: FetchFn;

  constructor(config: Pick<GithubConfig, 'owner' | 'repo' | 'branch' | 'token'>, fetchFn: FetchFn = (...a) => fetch(...a)) {
    this.config = config;
    this.fetchFn = fetchFn;
  }

  private get repoPath(): string {
    return `/repos/${encodeURIComponent(this.config.owner)}/${encodeURIComponent(this.config.repo)}`;
  }

  private contentsUrl(path: string, withRef = true): string {
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const ref = withRef ? `?ref=${encodeURIComponent(this.config.branch)}` : '';
    return `${API}${this.repoPath}/contents/${encoded}${ref}`;
  }

  private async request(url: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        ...init,
        // Indispensable : GitHub renvoie `Cache-Control: max-age=60`. Un sha resté
        // en cache après une écriture provoquerait des conflits en boucle.
        cache: 'no-store',
        headers: {
          Accept: accept,
          Authorization: `Bearer ${this.config.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new GithubError('network');
    }
    if (res.ok) return res;

    const body = (await res.json().catch(() => ({}))) as { message?: string };
    const detail = body.message;
    switch (res.status) {
      case 401:
        throw new GithubError('auth', 401);
      case 403:
      case 429:
        if (res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0') {
          throw new GithubError('rate-limit', res.status);
        }
        throw new GithubError('forbidden', 403, detail);
      case 404:
        throw new GithubError('not-found', 404, detail);
      case 409:
        throw new GithubError('conflict', 409, detail);
      case 422:
        // « sha wasn't supplied » / « does not match » : le fichier a changé.
        throw new GithubError(/sha/i.test(detail ?? '') ? 'conflict' : 'invalid', 422, detail);
      default:
        throw new GithubError(res.status >= 500 ? 'server' : 'invalid', res.status, detail);
    }
  }

  /** Infos du repo, dont les permissions du token. */
  async getRepo(): Promise<{ permissions?: { push?: boolean }; default_branch: string; private: boolean }> {
    return (await this.request(`${API}${this.repoPath}`)).json();
  }

  async getBranch(): Promise<void> {
    await this.request(`${API}${this.repoPath}/branches/${encodeURIComponent(this.config.branch)}`);
  }

  async getUser(): Promise<{ login: string }> {
    return (await this.request(`${API}/user`)).json();
  }

  /** Lit un fichier texte. `null` s'il n'existe pas. */
  async getFile(path: string): Promise<RemoteFile | null> {
    let res: Response;
    try {
      res = await this.request(this.contentsUrl(path));
    } catch (e) {
      if (isGithubError(e, 'not-found')) return null;
      throw e;
    }
    const json = (await res.json()) as { sha: string; content?: string; encoding?: string; size: number };
    if (json.encoding === 'base64' && json.content !== undefined) {
      return { sha: json.sha, text: base64ToUtf8(json.content) };
    }
    // Fichier > 1 Mo : le contenu n'est pas inline (`encoding: "none"`), on le relit en brut.
    const raw = await this.request(this.contentsUrl(path), {}, 'application/vnd.github.raw+json');
    return { sha: json.sha, text: await raw.text() };
  }

  /** Lit un fichier binaire (photo). */
  async getBlob(path: string): Promise<Blob> {
    return (await this.request(this.contentsUrl(path), {}, 'application/vnd.github.raw+json')).blob();
  }

  /** sha d'un fichier existant, ou undefined. */
  async getSha(path: string): Promise<string | undefined> {
    try {
      const res = await this.request(this.contentsUrl(path), {}, 'application/vnd.github.object+json');
      return ((await res.json()) as { sha: string }).sha;
    } catch (e) {
      if (isGithubError(e, 'not-found')) return undefined;
      throw e;
    }
  }

  /**
   * Le token peut-il écrire dans le dépôt ? `permissions.push` du dépôt décrit
   * le compte, pas le token : un token en lecture seule (fine-grained sans
   * « Contents : Read and write », ou classique sans portée) l'affiche à true
   * mais chaque écriture échoue. On essaie donc vraiment d'écrire : un blob
   * Git isolé, qui n'apparaît dans aucun commit ni aucune branche.
   */
  async canWriteContents(): Promise<boolean> {
    try {
      await this.request(`${API}${this.repoPath}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: 'Prospection associations : test d’écriture', encoding: 'utf-8' }),
      });
      return true;
    } catch (e) {
      if (isGithubError(e, 'forbidden') || isGithubError(e, 'not-found')) return false;
      throw e;
    }
  }

  /** Crée ou remplace un fichier. `contentBase64` doit déjà être encodé. Renvoie le nouveau sha. */
  async putFile(path: string, contentBase64: string, message: string, sha?: string): Promise<string> {
    let res: Response;
    try {
      res = await this.request(this.contentsUrl(path, false), {
        method: 'PUT',
        body: JSON.stringify({ message, content: contentBase64, branch: this.config.branch, ...(sha ? { sha } : {}) }),
      });
    } catch (e) {
      // On vient de lire ce fichier : un refus ici vient du token, pas du dépôt.
      if (isGithubError(e, 'forbidden') || isGithubError(e, 'not-found')) throw new GithubError('read-only', e.status);
      throw e;
    }
    const json = (await res.json()) as { content: { sha: string } };
    return json.content.sha;
  }
}

/**
 * Vérifie une configuration avant de l'enregistrer : token valide, repo
 * accessible, branche existante, droit d'écriture du compte (`canWrite`) et
 * du token lui-même (`tokenCanWrite`).
 */
export async function verifyConnection(
  config: Pick<GithubConfig, 'owner' | 'repo' | 'branch' | 'token'>,
  fetchFn?: FetchFn,
): Promise<{ login: string; canWrite: boolean; tokenCanWrite: boolean; isPrivate: boolean }> {
  const api = new GithubApi(config, fetchFn);
  const user = await api.getUser();
  const repo = await api.getRepo();
  try {
    await api.getBranch();
  } catch (e) {
    if (isGithubError(e, 'not-found')) {
      throw new Error(
        `Branche « ${config.branch} » introuvable (branche par défaut : « ${repo.default_branch} »). Si le dépôt est vide, ajoute-lui un README.`,
      );
    }
    throw e;
  }
  const canWrite = repo.permissions?.push ?? false;
  const tokenCanWrite = canWrite && (await api.canWriteContents());
  return { login: user.login, canWrite, tokenCanWrite, isPrivate: repo.private };
}

/** Message d'erreur à afficher si la connexion ne permet pas d'écrire, sinon undefined. */
export function writeAccessProblem(info: { login: string; canWrite: boolean; tokenCanWrite: boolean }): string | undefined {
  if (!info.canWrite) return `Le compte ${info.login} n’a pas le droit d’écrire sur ce dépôt. Demande à être ajouté comme collaborateur, puis accepte l’invitation reçue par email (ou sur github.com/notifications).`;
  if (!info.tokenCanWrite)
    return `Le compte ${info.login} a bien accès au dépôt, mais ce token ne permet que la lecture : impossible d’enregistrer quoi que ce soit. Crée un token classique avec la portée « public_repo » (lien ci-dessous), ou un token fine-grained avec la permission « Contents : Read and write » sur ce dépôt.`;
  return undefined;
}
