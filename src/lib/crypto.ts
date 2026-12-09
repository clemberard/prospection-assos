/**
 * Chiffrement des données avec une phrase de passe partagée par l'équipe.
 *
 * - Clé : PBKDF2-SHA-256 (600 000 itérations) → AES-GCM 256 bits.
 * - Chaque écriture utilise un IV aléatoire neuf ; le sel ne change qu'avec la phrase de passe.
 * - AES-GCM est authentifié : une mauvaise phrase de passe ou un fichier altéré
 *   fait échouer le déchiffrement, rien ne passe silencieusement.
 */
import { base64ToBytes, bytesToBase64 } from './base64';

export const FILE_FORMAT = 'prospection-assos/chiffre';
export const PBKDF2_ITERATIONS = 600_000;

export interface EncryptedFile {
  format: typeof FILE_FORMAT;
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: 'AES-GCM';
  iv: string;
  data: string;
}

/** Une clé dérivée, avec le sel qui l'a produite. */
export interface TeamKey {
  key: CryptoKey;
  salt: string;
  iterations: number;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('Phrase de passe incorrecte (ou fichier de données altéré).');
    this.name = 'WrongPassphraseError';
  }
}

export class NotEncryptedFileError extends Error {
  constructor() {
    super('Le fichier de données n’est pas au format attendu.');
    this.name = 'NotEncryptedFileError';
  }
}

const subtle = () => globalThis.crypto.subtle;

const bufferOf = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

export function randomSalt(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveKey(passphrase: string, salt: string, iterations = PBKDF2_ITERATIONS): Promise<TeamKey> {
  const material = await subtle().importKey('raw', bufferOf(new TextEncoder().encode(passphrase.normalize('NFC'))), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const key = await subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bufferOf(base64ToBytes(salt)), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    true, // exportable : pour « se souvenir de cet appareil »
    ['encrypt', 'decrypt'],
  );
  return { key, salt, iterations };
}

/** Lit l'en-tête d'un fichier chiffré (sel, itérations) sans le déchiffrer. */
export function parseEncryptedFile(text: string): EncryptedFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new NotEncryptedFileError();
  }
  const f = value as Partial<EncryptedFile> | null;
  if (!f || f.format !== FILE_FORMAT || f.version !== 1 || !f.kdf?.salt || !f.iv || typeof f.data !== 'string') {
    throw new NotEncryptedFileError();
  }
  return f as EncryptedFile;
}

export async function encryptText(plain: string, teamKey: TeamKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await subtle().encrypt({ name: 'AES-GCM', iv: bufferOf(iv) }, teamKey.key, bufferOf(new TextEncoder().encode(plain)));
  const file: EncryptedFile = {
    format: FILE_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: teamKey.iterations, salt: teamKey.salt },
    cipher: 'AES-GCM',
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipher)),
  };
  return `${JSON.stringify(file, null, 1)}\n`;
}

export async function decryptText(text: string, teamKey: TeamKey): Promise<string> {
  const file = parseEncryptedFile(text);
  if (file.kdf.salt !== teamKey.salt || file.kdf.iterations !== teamKey.iterations) {
    // La phrase de passe a été changée par quelqu'un de l'équipe.
    throw new WrongPassphraseError();
  }
  try {
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: bufferOf(base64ToBytes(file.iv)) },
      teamKey.key,
      bufferOf(base64ToBytes(file.data)),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphraseError();
  }
}

/** Déchiffre avec une phrase de passe : dérive la clé à partir du sel du fichier. */
export async function unlock(text: string, passphrase: string): Promise<{ teamKey: TeamKey; plain: string }> {
  const file = parseEncryptedFile(text);
  const teamKey = await deriveKey(passphrase, file.kdf.salt, file.kdf.iterations);
  return { teamKey, plain: await decryptText(text, teamKey) };
}

// ------------------------------------------------------------- mémorisation

export interface StoredKey {
  raw: string;
  salt: string;
  iterations: number;
}

export async function exportKey(teamKey: TeamKey): Promise<StoredKey> {
  const raw = new Uint8Array(await subtle().exportKey('raw', teamKey.key));
  return { raw: bytesToBase64(raw), salt: teamKey.salt, iterations: teamKey.iterations };
}

export async function importKey(stored: StoredKey): Promise<TeamKey> {
  const key = await subtle().importKey('raw', bufferOf(base64ToBytes(stored.raw)), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  return { key, salt: stored.salt, iterations: stored.iterations };
}
