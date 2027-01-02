import { inject, Injectable, InjectionToken } from '@angular/core';
import {
  CIPHER,
  decryptWith,
  encode,
  encryptWith,
  toBytes,
  toText,
} from '@shared/encryption.helper';
import { environment } from 'environments/environment';
import { GoogleSignIn, KeyLock, StudentKeySource } from './student-key.types';

export const STUDENT_KEY_SOURCE = new InjectionToken<StudentKeySource>(
  'Student key source',
  {
    factory: () => environment,
  }
);

const { subtle } = crypto;
const LOCK = 'RSA-OAEP';
const HASH = 'SHA-256';
const MOST_WAIT = 5000;

async function makeLock(secret: string): Promise<KeyLock> {
  const { publicKey, privateKey } = await subtle.generateKey(
    {
      name: LOCK,
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: HASH,
    },
    false,
    ['wrapKey', 'unwrapKey']
  );
  const spki = await subtle.exportKey('spki', publicKey);
  const fingerprints = await Promise.all([
    subtle.digest(HASH, spki),
    subtle.digest(HASH, encode(secret)),
  ]);
  return {
    publicKey: toText(spki),
    privateKey,
    nonce: fingerprints.map((bytes) => toText(bytes)).join('.'),
  };
}

const answerOf = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function keyStore<T>(
  mode: IDBTransactionMode,
  ask: (keys: IDBObjectStore) => IDBRequest<T>
): Promise<T | undefined> {
  try {
    const opening = indexedDB.open('monstar', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
    const database = await answerOf(opening);
    const keys = database.transaction('keys', mode).objectStore('keys');
    const answer = answerOf(ask(keys));
    database.close();
    return await answer;
  } catch {
    return undefined;
  }
}

@Injectable({ providedIn: 'root' })
export class StudentKeyService {
  readonly secret = toText(crypto.getRandomValues(new Uint8Array(32)));
  private readonly source = inject(STUDENT_KEY_SOURCE);
  private lock?: Promise<KeyLock>;
  private signIn?: GoogleSignIn;
  private readonly keys = new Map<string, CryptoKey>();

  async nonce(): Promise<string> {
    return (await this.getLock()).nonce;
  }

  async signedIn(signIn: GoogleSignIn) {
    this.signIn = signIn;
    try {
      await this.fetchKey(signIn);
    } catch {
      return;
    }
  }

  async has(userId: string): Promise<boolean> {
    return this.signIn?.userId === userId || !!(await this.findKey(userId));
  }

  async encrypt(userId: string, data: unknown): Promise<string> {
    return encryptWith(await this.getKey(userId), data);
  }

  async decrypt(userId: string, encrypted: string): Promise<unknown> {
    return decryptWith(await this.getKey(userId), encrypted);
  }

  async forget(userId: string) {
    this.signIn = undefined;
    this.keys.delete(userId);
    await keyStore('readwrite', (keys) => keys.delete(userId));
  }

  private getLock(): Promise<KeyLock> {
    this.lock ??= makeLock(this.secret);
    return this.lock;
  }

  private async getKey(userId: string): Promise<CryptoKey> {
    const key = await this.findKey(userId);
    if (key) return key;
    if (this.signIn?.userId !== userId)
      throw new Error('This browser has no key to these marks');
    return this.fetchKey(this.signIn);
  }

  private async findKey(userId: string): Promise<CryptoKey | undefined> {
    const key =
      this.keys.get(userId) ??
      (await keyStore<CryptoKey | undefined>('readonly', (keys) =>
        keys.get(userId)
      ));
    if (key) this.keys.set(userId, key);
    return key;
  }

  private async fetchKey(signIn: GoogleSignIn): Promise<CryptoKey> {
    const { userId, idToken } = signIn;
    const key =
      'localStudentKey' in this.source
        ? await this.source.localStudentKey(idToken)
        : await this.requestKey(idToken, this.source.keyServiceUrl);
    if (this.signIn !== signIn) throw new Error('Signed out in the meantime');
    this.keys.set(userId, key);
    await keyStore('readwrite', (keys) => keys.put(key, userId));
    return key;
  }

  private async requestKey(idToken: string, url: string): Promise<CryptoKey> {
    const { publicKey, privateKey } = await this.getLock();
    const response = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({ idToken, publicKey }),
      signal: AbortSignal.timeout(MOST_WAIT),
    });
    if (!response.ok) throw new Error('The key service gave no key');

    const { studentKey }: { studentKey: string } = await response.json();
    return subtle.unwrapKey(
      'raw',
      toBytes(studentKey),
      privateKey,
      LOCK,
      CIPHER,
      false,
      ['encrypt', 'decrypt']
    );
  }
}
