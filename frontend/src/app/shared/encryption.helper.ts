const { subtle } = crypto;
export const CIPHER = 'AES-GCM';

export const toText = (bytes: ArrayBuffer | Uint8Array) => {
  const letters = Array.from(new Uint8Array(bytes), (byte) =>
    String.fromCharCode(byte)
  );
  return btoa(letters.join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
};

export const toBytes = (text: string) =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.charCodeAt(0)
  );

export const encode = (text: string) => new TextEncoder().encode(text);

export async function encryptWith(
  key: CryptoKey,
  data: unknown
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = encode(JSON.stringify(data));
  const encrypted = await subtle.encrypt({ name: CIPHER, iv }, key, text);
  return `${toText(iv)}.${toText(encrypted)}`;
}

export async function decryptWith(
  key: CryptoKey,
  encrypted: string
): Promise<unknown> {
  const [iv, bytes] = encrypted.split('.').map(toBytes);
  const text = await subtle.decrypt({ name: CIPHER, iv }, key, bytes);
  return JSON.parse(new TextDecoder().decode(text));
}
