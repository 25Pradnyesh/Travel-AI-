export const linkTokenPattern = /^[a-f0-9]{64}$/;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createLinkToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
}

export async function verifySignature(
  raw: ArrayBuffer,
  header: string | null,
  secret?: string,
): Promise<boolean> {
  const match = header?.match(/^sha256=([a-f0-9]{64})$/i);
  if (!match || !secret) return false;

  const signature = Uint8Array.from(match[1].match(/../g)!, (byte) => parseInt(byte, 16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  // Web Crypto performs the HMAC comparison in constant time.
  return await crypto.subtle.verify('HMAC', key, signature, raw);
}
