/** Ce qui reste sur l'appareil entre deux visites (localStorage uniquement). */
import type { GithubConfig } from '../data/github/config';
import type { StoredKey } from '../lib/crypto';

const CONFIG = 'prospection:github';
const KEY = 'prospection:cle';
const ME = 'prospection:moi';

function read<T>(name: string): T | undefined {
  try {
    const raw = localStorage.getItem(name);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export const loadConfig = () => {
  const c = read<GithubConfig>(CONFIG);
  return c?.owner && c.repo && c.branch && c.token ? c : undefined;
};
export const saveConfig = (c: GithubConfig) => localStorage.setItem(CONFIG, JSON.stringify(c));

/** Clé mémorisée ; sinon, elle ne vit que le temps de l'onglet (sessionStorage). */
export const loadStoredKey = () => read<StoredKey>(KEY) ?? readSession();
export function saveStoredKey(k: StoredKey, remember: boolean) {
  sessionStorage.setItem(KEY, JSON.stringify(k));
  if (remember) localStorage.setItem(KEY, JSON.stringify(k));
  else localStorage.removeItem(KEY);
}
export const isKeyRemembered = () => !!localStorage.getItem(KEY);
function readSession(): StoredKey | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredKey) : undefined;
  } catch {
    return undefined;
  }
}

export const loadMe = () => localStorage.getItem(ME) ?? undefined;
export const saveMe = (id: string) => localStorage.setItem(ME, id);

/** Déconnexion de cet appareil : token, clé et choix « je suis ». */
export function clearSession() {
  localStorage.removeItem(CONFIG);
  localStorage.removeItem(KEY);
  localStorage.removeItem(ME);
  sessionStorage.removeItem(KEY);
}

export function forgetKey() {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
}
