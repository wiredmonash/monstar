import assert from 'node:assert/strict';
import { before, mock, test } from 'node:test';
import worker from './worker.ts';

const { subtle } = crypto;
const RSA = {
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
};
const SIGNATURE = { ...RSA, name: 'RSASSA-PKCS1-v1_5' };
const LOCK = { ...RSA, name: 'RSA-OAEP' };
const SITE = 'https://monstar.example';
const env = {
  MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
  GOOGLE_CLIENT_ID: 'monstar',
  SITE,
};

const toText = (bytes: ArrayBuffer | string) =>
  Buffer.from(bytes as string).toString('base64url');
const newSigner = () => subtle.generateKey(SIGNATURE, true, ['sign', 'verify']);

let google: CryptoKeyPair;
let stranger: CryptoKeyPair;

before(async () => {
  [google, stranger] = await Promise.all([newSigner(), newSigner()]);
  const published = await subtle.exportKey('jwk', google.publicKey);
  mock.method(globalThis, 'fetch', async () =>
    Response.json({ keys: [{ ...published, kid: 'google' }] })
  );
});

async function newBrowser() {
  const pair = await subtle.generateKey(LOCK, false, ['wrapKey', 'unwrapKey']);
  const publicKey = await subtle.exportKey('spki', pair.publicKey);
  const fingerprint = toText(await subtle.digest('SHA-256', publicKey));
  return {
    privateKey: pair.privateKey,
    publicKey: toText(publicKey),
    nonce: `${fingerprint}.for-monstar`,
  };
}

async function signIn(claims: object, signer = google, kid = 'google') {
  const head = toText(JSON.stringify({ alg: 'RS256', kid }));
  const body = toText(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: 'monstar',
      exp: Date.now() / 1000 + 60,
      ...claims,
    })
  );
  const signature = await subtle.sign(
    SIGNATURE,
    signer.privateKey,
    Buffer.from(`${head}.${body}`)
  );
  return `${head}.${body}.${toText(signature)}`;
}

const send = (body: string, settings = env) =>
  worker.fetch(new Request(SITE, { method: 'POST', body }), settings);

const ask = (idToken: string, publicKey: string, settings = env) =>
  send(JSON.stringify({ idToken, publicKey }), settings);

async function openKey(answer: Response, privateKey: CryptoKey) {
  const { studentKey } = await answer.json();
  return subtle.unwrapKey(
    'raw',
    Buffer.from(studentKey, 'base64url'),
    privateKey,
    'RSA-OAEP',
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );
}

async function keyOf(student: string) {
  const browser = await newBrowser();
  const idToken = await signIn({ sub: student, nonce: browser.nonce });
  return openKey(await ask(idToken, browser.publicKey), browser.privateKey);
}

test('every device of a student opens their marks, and no other student', async () => {
  const [laptop, phone, other] = await Promise.all(['1', '1', '2'].map(keyOf));
  const algorithm = { name: 'AES-GCM', iv: new Uint8Array(12) };
  const marks = await subtle.encrypt(algorithm, laptop, Buffer.from('71'));

  const opened = await subtle.decrypt(algorithm, phone, marks);
  assert.equal(Buffer.from(opened).toString(), '71');
  await assert.rejects(subtle.decrypt(algorithm, other, marks));
});

test('opens marks that were saved before', async () => {
  const opened = await subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(12) },
    await keyOf('1'),
    Buffer.from('oO-ppQMSHysA3RtdQkqtZ9Pv', 'base64url')
  );
  assert.equal(Buffer.from(opened).toString(), '71');
});

test('takes both names that Google signs with', async () => {
  const { publicKey, nonce } = await newBrowser();
  for (const iss of ['https://accounts.google.com', 'accounts.google.com']) {
    const idToken = await signIn({ sub: '1', nonce, iss });
    assert.equal((await ask(idToken, publicKey)).status, 200);
  }
});

test('MonSTAR cannot use a sign-in it has seen', async () => {
  const [student, monstar] = await Promise.all([newBrowser(), newBrowser()]);
  const idToken = await signIn({ sub: '1', nonce: student.nonce });

  assert.equal((await ask(idToken, monstar.publicKey)).status, 401);
  const answer = await ask(idToken, student.publicKey);
  await assert.rejects(openKey(answer, monstar.privateKey));
});

test('refuses a sign-in that is faked, old or meant for something else', async () => {
  const { publicKey, nonce } = await newBrowser();
  const claims = { sub: '1', nonce };
  const [head, , signature] = (await signIn({ ...claims, sub: '2' })).split(
    '.'
  );
  const [, changedBody] = (await signIn(claims)).split('.');

  const refused = await Promise.all([
    signIn(claims, stranger),
    signIn(claims, google, 'unknown'),
    `${head}.${changedBody}.${signature}`,
    signIn({ ...claims, exp: Date.now() / 1000 - 1 }),
    signIn({ ...claims, exp: undefined }),
    signIn({ ...claims, aud: 'another-site' }),
    signIn({ ...claims, iss: 'https://another.example' }),
    signIn({ sub: '1' }),
  ]);
  for (const idToken of refused) {
    assert.equal((await ask(idToken, publicKey)).status, 401);
  }
});

test('hands out nothing without a proper master key', async () => {
  const { publicKey, nonce } = await newBrowser();
  const idToken = await signIn({ sub: '1', nonce });

  for (const MASTER_KEY of ['', 'cGFzc3dvcmQ=']) {
    const answer = await ask(idToken, publicKey, { ...env, MASTER_KEY });
    assert.equal(answer.status, 500);
  }
});

test('answers only our site, and survives rubbish', async () => {
  for (const body of ['', 'null', '{}', '{"idToken":"a.b.c"}']) {
    assert.equal((await send(body)).status, 500);
  }
  const visit = await worker.fetch(new Request(SITE), env);
  assert.equal(visit.status, 405);
  const preflight = await worker.fetch(
    new Request(SITE, { method: 'OPTIONS' }),
    env
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), SITE);
});
