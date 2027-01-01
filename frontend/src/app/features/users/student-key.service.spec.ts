import { TestBed } from '@angular/core/testing';
import { environment } from 'environments/environment';
import { environment as development } from 'environments/environment.development';
import { environment as preview } from 'environments/environment.preview';
import { STUDENT_KEY_SOURCE, StudentKeyService } from './student-key.service';

const { subtle } = crypto;
const marks = { units: [{ code: 'FIT2004', mark: 80 }] };

const toBytes = (text: string) =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.charCodeAt(0)
  );
const toText = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fingerprint = async (bytes: Uint8Array) =>
  toText(await subtle.digest('SHA-256', bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

async function keyService(_: unknown, request?: RequestInit) {
  const { idToken, publicKey } = JSON.parse(String(request?.body));
  const lock = await subtle.importKey(
    'spki',
    toBytes(publicKey),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );
  const key = new TextEncoder().encode(`key of ${idToken}`.padEnd(32));
  return Response.json({
    studentKey: toText(await subtle.encrypt('RSA-OAEP', lock, key)),
  });
}

describe('StudentKeyService', () => {
  let studentKey: StudentKeyService;
  let service: jasmine.Spy<typeof fetch>;

  const openPage = () => {
    TestBed.resetTestingModule();
    studentKey = TestBed.inject(StudentKeyService);
  };
  const signIn = (userId: string) =>
    studentKey.signedIn({ userId, idToken: `token of ${userId}` });

  beforeEach(() => {
    service = spyOn(window, 'fetch').and.callFake(keyService);
    openPage();
  });

  afterEach(async () => {
    await studentKey.forget('ann');
    await studentKey.forget('bob');
  });

  it('opens local Worker saves across development and preview without fetching a key', async () => {
    const token = (sub: string) =>
      'header.' + btoa(JSON.stringify({ sub })) + '.signature';
    const saved =
      'c2F2ZWQgYmVmb3Jl.iCMg3JhcxQeaAShjetBpsBkoDi-Y4wg2j2zyc2I8ayR9EPspnj6XKq6ma9g6GmBKcl8oGGivzwM';
    for (const source of [development, preview]) {
      TestBed.resetTestingModule();
      TestBed.overrideProvider(STUDENT_KEY_SOURCE, { useValue: source });
      studentKey = TestBed.inject(StudentKeyService);
      await studentKey.signedIn({ userId: 'ann', idToken: token('123456789') });
      expect(await studentKey.decrypt('ann', saved)).toEqual(marks);
      const encrypted = await studentKey.encrypt('ann', marks);
      await studentKey.signedIn({ userId: 'bob', idToken: token('987654321') });
      await expectAsync(studentKey.decrypt('bob', encrypted)).toBeRejected();
      await studentKey.forget('ann');
      await studentKey.forget('bob');
    }
    expect(service).not.toHaveBeenCalled();
  });

  it('lets Google sign its lock and its secret, and keeps the secret from the key service', async () => {
    const nonce = await studentKey.nonce();
    await signIn('ann');

    const [url, request] = service.calls.mostRecent().args;
    expect(url).toBe(environment.keyServiceUrl);
    const { publicKey, ...rest } = JSON.parse(String(request?.body));
    expect(rest).toEqual({ idToken: 'token of ann' });

    const secret = new TextEncoder().encode(studentKey.secret);
    expect(nonce).toBe(
      `${await fingerprint(toBytes(publicKey))}.${await fingerprint(secret)}`
    );
  });

  it('gives back the marks it encrypted, also after a reload', async () => {
    await signIn('ann');
    const encrypted = await studentKey.encrypt('ann', marks);
    expect(encrypted).toMatch(/^[\w-]+\.[\w-]+$/);
    expect(await studentKey.encrypt('ann', marks)).not.toBe(encrypted);

    openPage();
    expect(await studentKey.has('ann')).toBeTrue();
    expect(await studentKey.decrypt('ann', encrypted)).toEqual(marks);
    expect(service).toHaveBeenCalledTimes(1);
  });

  it('opens marks that were saved before', async () => {
    await signIn('ann');
    const saved =
      'c2F2ZWQgYmVmb3Jl.tQkW1ys4RisiCsyJfbCu48RQjzG1EEHhv6aXFcmwElERmcqACkCkhk1yOBV8uyFcM7eWM1EatvA';
    expect(await studentKey.decrypt('ann', saved)).toEqual(marks);
  });

  it("can't open another student's marks", async () => {
    await signIn('ann');
    const encrypted = await studentKey.encrypt('ann', marks);
    await signIn('bob');
    await expectAsync(studentKey.decrypt('bob', encrypted)).toBeRejected();
  });

  it('signs in while the key service is down, and asks it again later', async () => {
    service.and.resolveTo(new Response(null, { status: 500 }));
    await signIn('ann');
    expect(await studentKey.has('ann')).toBeTrue();
    await expectAsync(studentKey.encrypt('ann', marks)).toBeRejected();

    service.and.callFake(keyService);
    const encrypted = await studentKey.encrypt('ann', marks);
    expect(await studentKey.decrypt('ann', encrypted)).toEqual(marks);
  });

  it('works for as long as the page is open when the browser keeps nothing', async () => {
    spyOn(indexedDB, 'open').and.throwError('blocked');
    await signIn('ann');
    const encrypted = await studentKey.encrypt('ann', marks);
    expect(await studentKey.decrypt('ann', encrypted)).toEqual(marks);
    expect(service).toHaveBeenCalledTimes(1);
  });

  it('has no key before a sign-in, nor once it is told to forget it', async () => {
    expect(await studentKey.has('ann')).toBeFalse();
    await signIn('ann');
    expect(await studentKey.has('ann')).toBeTrue();
    await studentKey.forget('ann');
    expect(await studentKey.has('ann')).toBeFalse();
    await expectAsync(studentKey.encrypt('ann', marks)).toBeRejected();
  });

  it('keeps no key that arrives after a sign-out', async () => {
    service.and.callFake(async (...request) => {
      await studentKey.forget('ann');
      return keyService(...request);
    });
    await signIn('ann');
    expect(await studentKey.has('ann')).toBeFalse();
  });
});
