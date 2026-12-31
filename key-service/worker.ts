import type { Env, GoogleKeys, KeyRequest, SignIn } from './worker.types';

const { subtle } = crypto;
const GOOGLE = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_SIGNATURE = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const BROWSER_LOCK = { name: 'RSA-OAEP', hash: 'SHA-256' };
const HMAC = { name: 'HMAC', hash: 'SHA-256' };

const toBytes = (text: string) =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.charCodeAt(0)
  );

const toText = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const readJson = (part: string) =>
  JSON.parse(new TextDecoder().decode(toBytes(part)));

async function readSignIn(idToken: string): Promise<SignIn | null> {
  const [head, body, signature] = idToken.split('.');
  const { keys }: GoogleKeys = await (await fetch(GOOGLE_KEYS)).json();
  const { kid } = readJson(head);
  const published = keys.find((key) => key.kid === kid);
  if (!published) return null;

  const googleKey = await subtle.importKey(
    'jwk',
    published,
    GOOGLE_SIGNATURE,
    false,
    ['verify']
  );
  const genuine = await subtle.verify(
    GOOGLE_SIGNATURE,
    googleKey,
    toBytes(signature),
    new TextEncoder().encode(`${head}.${body}`)
  );
  return genuine ? readJson(body) : null;
}

async function isMadeFor(publicKey: string, signIn: SignIn, clientId: string) {
  const fingerprint = await subtle.digest('SHA-256', toBytes(publicKey));
  return (
    GOOGLE.includes(signIn.iss) &&
    signIn.aud === clientId &&
    signIn.exp * 1000 > Date.now() &&
    signIn.nonce?.split('.')[0] === toText(fingerprint)
  );
}

async function lockStudentKey(
  student: string,
  publicKey: string,
  masterKey: string
) {
  const secret = toBytes(masterKey);
  if (secret.length !== 32) throw new Error('MASTER_KEY needs 32 bytes');

  const master = await subtle.importKey('raw', secret, HMAC, false, ['sign']);
  const studentKey = await subtle.sign(
    HMAC,
    master,
    new TextEncoder().encode(student)
  );
  const browserKey = await subtle.importKey(
    'spki',
    toBytes(publicKey),
    BROWSER_LOCK,
    false,
    ['encrypt']
  );
  return toText(await subtle.encrypt(BROWSER_LOCK, browserKey, studentKey));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = {
      'Access-Control-Allow-Origin': env.SITE,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers });
    }

    try {
      const { idToken, publicKey }: KeyRequest = await request.json();
      const signIn = await readSignIn(idToken);
      if (
        !signIn ||
        !(await isMadeFor(publicKey, signIn, env.GOOGLE_CLIENT_ID))
      ) {
        return Response.json(
          { message: 'Sign in with Google again' },
          { status: 401, headers }
        );
      }

      const studentKey = await lockStudentKey(
        signIn.sub,
        publicKey,
        env.MASTER_KEY
      );
      return Response.json({ studentKey }, { headers });
    } catch {
      return Response.json(
        { message: 'Could not hand out the key' },
        { status: 500, headers }
      );
    }
  },
};
