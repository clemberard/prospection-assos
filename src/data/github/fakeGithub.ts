/**
 * Faux serveur GitHub (Contents API) en mémoire, pour les tests.
 * Reproduit les comportements utiles : sha obligatoire et vérifié au PUT,
 * contenu base64 découpé en lignes, fichiers > 1 Mo non inline, erreurs.
 */
import { base64ToBytes, bytesToBase64 } from '../../lib/base64';

interface StoredFile {
  sha: string;
  bytes: Uint8Array;
}

export interface FakeRequest {
  method: string;
  url: string;
  cache?: RequestCache;
  body?: { message: string; content: string; sha?: string; branch: string };
}

export class FakeGithub {
  readonly files = new Map<string, StoredFile>();
  readonly requests: FakeRequest[] = [];
  readonly commits: string[] = [];
  private shaCounter = 0;

  /** Coupe le réseau : chaque requête lève une TypeError, comme fetch hors ligne. */
  offline = false;
  /** Statut HTTP forcé pour toutes les requêtes (ex. 401). */
  forceStatus?: number;
  /** Fichiers renvoyés sans contenu inline, comme GitHub au-delà de 1 Mo. */
  readonly largeFiles = new Set<string>();
  repoExists = true;
  canPush = true;
  /** Le token lui-même peut écrire (false : token en lecture seule sur un compte collaborateur). */
  tokenCanWrite = true;

  /** Écrit un fichier « depuis un autre appareil ». */
  setText(path: string, text: string): void {
    this.files.set(path, { sha: this.nextSha(), bytes: new TextEncoder().encode(text) });
  }

  getText(path: string): string | undefined {
    const f = this.files.get(path);
    return f && new TextDecoder().decode(f.bytes);
  }

  getJson<T = unknown>(path: string): T {
    return JSON.parse(this.getText(path) ?? 'null') as T;
  }

  private nextSha(): string {
    return `sha${++this.shaCounter}`;
  }

  fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as FakeRequest['body']) : undefined;
    this.requests.push({ method, url, cache: init?.cache, body });

    if (this.offline) throw new TypeError('Failed to fetch');
    if (this.forceStatus) return json({ message: 'forced' }, this.forceStatus);

    const { pathname } = new URL(url);
    if (pathname === '/user') return json({ login: 'tester' });

    const repoMatch = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(pathname);
    if (!repoMatch || !this.repoExists) return json({ message: 'Not Found' }, 404);
    const rest = repoMatch[3] ?? '';

    if (rest === '') return json({ default_branch: 'main', private: true, permissions: { push: this.canPush } });
    if (rest.startsWith('/branches/')) return rest === '/branches/main' ? json({ name: 'main' }) : json({ message: 'Branch not found' }, 404);

    if (rest === '/git/blobs' && method === 'POST') {
      if (!this.canPush || !this.tokenCanWrite) return json({ message: 'Resource not accessible by personal access token' }, 403);
      return json({ sha: this.nextSha() }, 201);
    }

    const contentMatch = /^\/contents\/(.+)$/.exec(rest);
    if (!contentMatch) return json({ message: 'Not Found' }, 404);
    const path = decodeURIComponent(contentMatch[1]!);
    const accept = new Headers(init?.headers).get('Accept') ?? '';

    if (method === 'GET') {
      const file = this.files.get(path);
      if (!file) return json({ message: 'Not Found' }, 404);
      if (accept.includes('raw')) return new Response(file.bytes.slice());
      if (this.largeFiles.has(path)) return json({ sha: file.sha, size: file.bytes.length, encoding: 'none', content: '' });
      // GitHub découpe le base64 en lignes de 60 caractères.
      const b64 = bytesToBase64(file.bytes).replace(/(.{60})/g, '$1\n');
      return json({ sha: file.sha, size: file.bytes.length, encoding: 'base64', content: b64 });
    }

    if (method === 'PUT' && body) {
      if (!this.canPush || !this.tokenCanWrite) return json({ message: 'Resource not accessible by personal access token' }, 403);
      const existing = this.files.get(path);
      if (existing && !body.sha) return json({ message: '"sha" wasn\'t supplied.' }, 422);
      if (existing && body.sha !== existing.sha) return json({ message: `${path} does not match ${body.sha}` }, 409);
      if (!existing && body.sha) return json({ message: 'sha does not match' }, 409);
      const sha = this.nextSha();
      this.files.set(path, { sha, bytes: base64ToBytes(body.content) });
      this.commits.push(body.message);
      return json({ content: { sha, path } }, existing ? 200 : 201);
    }

    return json({ message: 'Method not allowed' }, 405);
  };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}
