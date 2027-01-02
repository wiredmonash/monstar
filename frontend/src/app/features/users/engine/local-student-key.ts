export async function localStudentKey(idToken: string): Promise<CryptoKey> {
  const payload = idToken
    .split('.')[1]
    .replaceAll('-', '+')
    .replaceAll('_', '/');
  const { sub } = JSON.parse(atob(payload));
  if (typeof sub !== 'string' || !sub)
    throw new Error('Missing Google account ID');

  const master = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(32),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const key = await crypto.subtle.sign(
    'HMAC',
    master,
    new TextEncoder().encode(sub)
  );
  return crypto.subtle.importKey('raw', key, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}
