export interface KeyLock {
  publicKey: string;
  privateKey: CryptoKey;
  nonce: string;
}

export interface GoogleSignIn {
  userId: string;
  idToken: string;
}

export type StudentKeySource =
  | { localStudentKey: (idToken: string) => Promise<CryptoKey> }
  | { keyServiceUrl: string };
