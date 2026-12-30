export interface EncryptedSecretEnvelope {
  version: 1;
  alg: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
}

export const ENCRYPTED_VAULT_STORAGE_KEY = 'post_byok_encrypted_vault_v1';
export const MIN_VAULT_ITERATIONS = 100_000;
export const MAX_VAULT_ITERATIONS = 1_000_000;

export interface VaultSecretPayload {
  apiKey: string;
  provider?: string;
  baseUrl?: string;
  model?: string;
}

const DEFAULT_ITERATIONS = 100_000;

function isValidIterationCount(iterations: unknown): iterations is number {
  return (
    typeof iterations === 'number' &&
    Number.isInteger(iterations) &&
    iterations >= MIN_VAULT_ITERATIONS &&
    iterations <= MAX_VAULT_ITERATIONS
  );
}

export function loadEncryptedVault(): EncryptedSecretEnvelope | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ENCRYPTED_VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedSecretEnvelope;
    if (
      parsed?.version === 1 &&
      parsed?.alg === 'AES-GCM' &&
      parsed?.kdf === 'PBKDF2-SHA256' &&
      isValidIterationCount(parsed.iterations) &&
      typeof parsed.saltBase64 === 'string' &&
      typeof parsed.ivBase64 === 'string' &&
      typeof parsed.ciphertextBase64 === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearEncryptedVault(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ENCRYPTED_VAULT_STORAGE_KEY);
  } catch {
    // Ignore storage errors safely
  }
}

export function serializeVaultPayload(payload: VaultSecretPayload): string {
  return JSON.stringify({
    v: 1,
    apiKey: payload.apiKey,
    ...(payload.provider ? { provider: payload.provider } : {}),
    ...(payload.baseUrl !== undefined ? { baseUrl: payload.baseUrl } : {}),
    ...(payload.model !== undefined ? { model: payload.model } : {}),
  });
}

export function parseVaultPayload(decryptedText: string): VaultSecretPayload {
  const trimmed = decryptedText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<VaultSecretPayload> & { v?: number };
      if (parsed && parsed.v === 1 && typeof parsed.apiKey === 'string') {
        return {
          apiKey: parsed.apiKey,
          ...(typeof parsed.provider === 'string' ? { provider: parsed.provider } : {}),
          ...(typeof parsed.baseUrl === 'string' ? { baseUrl: parsed.baseUrl } : {}),
          ...(typeof parsed.model === 'string' ? { model: parsed.model } : {}),
        };
      }
    } catch {
      // Fallback to legacy plain-string secret
    }
  }
  return { apiKey: trimmed };
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Encrypts a user API key or BYOK config payload with a local passphrase via Web Crypto. */
export async function encryptSecretWithPassphrase(
  plaintext: string,
  passphrase: string,
): Promise<EncryptedSecretEnvelope> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, DEFAULT_ITERATIONS);
  const cipher = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(plaintext),
  );
  return {
    version: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: DEFAULT_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipher)),
  };
}

/** Decrypts an encrypted BYOK secret envelope with the matching passphrase. */
export async function decryptSecretWithPassphrase(
  envelope: EncryptedSecretEnvelope,
  passphrase: string,
): Promise<string> {
  if (
    !envelope ||
    envelope.version !== 1 ||
    envelope.alg !== 'AES-GCM' ||
    envelope.kdf !== 'PBKDF2-SHA256' ||
    !isValidIterationCount(envelope.iterations)
  ) {
    throw new Error('تنسيق الخزنة المشفّرة غير صالح.');
  }
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const key = await deriveAesKey(passphrase, salt, envelope.iterations);
  try {
    const plain = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('كلمة المرور غير صحيحة أو البيانات تالفة.');
  }
}
