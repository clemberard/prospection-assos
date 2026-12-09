/** Connexion GitHub de cet appareil. Stockée uniquement dans le localStorage. */
export interface GithubConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  /** Login GitHub du propriétaire du token. */
  login?: string;
}

/** 'owner/repo' (ou une URL GitHub collée) → { owner, repo }. */
export function parseRepo(input: string): { owner: string; repo: string } | undefined {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/^git@github\.com:/, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  const match = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(cleaned);
  return match ? { owner: match[1]!, repo: match[2]! } : undefined;
}

/**
 * Dépôt deviné depuis l'adresse du site : https://<owner>.github.io/<repo>/.
 * Permet de préremplir l'écran de connexion.
 */
export function guessRepoFromLocation(loc: Pick<Location, 'hostname' | 'pathname'>): string {
  const host = /^([A-Za-z0-9-]+)\.github\.io$/i.exec(loc.hostname);
  const repo = loc.pathname.split('/').filter(Boolean)[0];
  if (host && repo) return `${host[1]}/${repo}`;
  return 'clemberard/prospection-assos';
}

/** Identifiant des données locales (cache, file d'attente) pour un dépôt + branche. */
export function storageKey(config: Pick<GithubConfig, 'owner' | 'repo' | 'branch'>): string {
  return `${config.owner}/${config.repo}@${config.branch}`.toLowerCase();
}
