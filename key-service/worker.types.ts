export interface Env {
  MASTER_KEY: string;
  GOOGLE_CLIENT_ID: string;
  SITE: string;
}

export interface GoogleKeys {
  keys: (JsonWebKey & { kid: string })[];
}

export interface KeyRequest {
  idToken: string;
  publicKey: string;
}

export interface SignIn {
  iss: string;
  aud: string;
  exp: number;
  nonce?: string;
  sub: string;
}
