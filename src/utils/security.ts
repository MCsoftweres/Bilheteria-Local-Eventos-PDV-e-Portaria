const PBKDF2_ITERATIONS = 120_000;
const SIGNATURE_HEX_LENGTH = 16;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error('Formato hexadecimal inválido.');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPasswordPbkdf2(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Web Crypto API (PBKDF2) indisponível neste navegador.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const saltBytes = hexToBytes(saltHex);
  const saltBuffer = new ArrayBuffer(saltBytes.length);
  new Uint8Array(saltBuffer).set(saltBytes);

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPasswordPbkdf2(
  password: string,
  saltHex: string,
  expectedHashHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<boolean> {
  try {
    const computed = await hashPasswordPbkdf2(password, saltHex, iterations);
    return constantTimeEqual(computed.toLowerCase(), expectedHashHex.toLowerCase());
  } catch {
    return false;
  }
}

export async function importHmacKeyFromHex(secretHex: string): Promise<CryptoKey> {
  const keyBytes = hexToBytes(secretHex);
  const keyBuffer = new ArrayBuffer(keyBytes.length);
  new Uint8Array(keyBuffer).set(keyBytes);
  return crypto.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signTicketPayload(
  hmacKey: CryptoKey,
  code: string,
  eventId: string,
  issuedAt: string
): Promise<string> {
  const canonical = `${code.toUpperCase()}|${eventId}|${issuedAt}`;
  const encoder = new TextEncoder();
  const sigBuffer = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    encoder.encode(canonical)
  );
  const fullHex = bytesToHex(new Uint8Array(sigBuffer)).toUpperCase();
  return fullHex.slice(0, SIGNATURE_HEX_LENGTH);
}

export async function verifyTicketSignature(
  hmacKey: CryptoKey,
  code: string,
  eventId: string,
  issuedAt: string,
  providedSignature: string
): Promise<boolean> {
  const cleanSig = providedSignature.trim().toUpperCase();
  if (cleanSig.length !== SIGNATURE_HEX_LENGTH || !/^[0-9A-F]+$/.test(cleanSig)) {
    return false;
  }
  const expected = await signTicketPayload(hmacKey, code, eventId, issuedAt);
  return constantTimeEqual(expected, cleanSig);
}

export function formatSignedQrToken(code: string, signature: string): string {
  return `${code.toUpperCase()}.${signature.toUpperCase()}`;
}

export function parseSignedQrInput(raw: string): {
  code: string;
  signature: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { code: '', signature: null };
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        code?: unknown;
        signature?: unknown;
        sig?: unknown;
      };
      if (typeof parsed.code === 'string') {
        const sig =
          typeof parsed.signature === 'string'
            ? parsed.signature
            : typeof parsed.sig === 'string'
              ? parsed.sig
              : null;
        return {
          code: parsed.code.trim().toUpperCase(),
          signature: sig ? sig.trim().toUpperCase() : null,
        };
      }
    } catch {
      // Segue para parsing padrão
    }
  }

  const normalized = trimmed.toUpperCase().replace(/\s+/g, '');
  const dotIndex = normalized.lastIndexOf('.');
  if (dotIndex > 0 && dotIndex < normalized.length - 1) {
    const codePart = normalized.slice(0, dotIndex);
    const sigPart = normalized.slice(dotIndex + 1);
    return { code: codePart, signature: sigPart };
  }

  return { code: normalized, signature: null };
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new ArrayBuffer(bytes.length);
  new Uint8Array(copy).set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return bytesToHex(new Uint8Array(digest));
}

export function sanitizeText(value: string, maxLength = 400): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}
