import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptSecretWithPassphrase,
  encryptSecretWithPassphrase,
  parseVaultPayload,
  serializeVaultPayload,
} from './byokCrypto.ts';

test('encryptSecretWithPassphrase and decryptSecretWithPassphrase roundtrip cleanly', async () => {
  const secret = 'AIzaSyDemoEncryptTestKey123456';
  const envelope = await encryptSecretWithPassphrase(secret, 'StrongPass!9');
  assert.equal(envelope.alg, 'AES-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.ciphertextBase64.includes('AIza'), false);

  const decrypted = await decryptSecretWithPassphrase(envelope, 'StrongPass!9');
  assert.equal(decrypted, secret);
});

test('decryptSecretWithPassphrase rejects wrong passphrase, short passphrases, and tampered iteration counts', async () => {
  await assert.rejects(() => encryptSecretWithPassphrase('sk-test', '123'));
  const envelope = await encryptSecretWithPassphrase('sk-test-value', 'CorrectPass1');
  await assert.rejects(() => decryptSecretWithPassphrase(envelope, 'WrongPass2'));
  await assert.rejects(() =>
    decryptSecretWithPassphrase({ ...envelope, iterations: 1 }, 'CorrectPass1'),
  );
  await assert.rejects(() =>
    decryptSecretWithPassphrase({ ...envelope, iterations: 99_999_999 }, 'CorrectPass1'),
  );
});

test('vault payload serialization preserves provider metadata and decodes legacy plain keys', async () => {
  const encoded = serializeVaultPayload({
    apiKey: 'sk-deepseek-demo',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  });
  const env = await encryptSecretWithPassphrase(encoded, 'VaultPass!7');
  const dec = await decryptSecretWithPassphrase(env, 'VaultPass!7');
  assert.deepEqual(parseVaultPayload(dec), {
    apiKey: 'sk-deepseek-demo',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  });
  assert.deepEqual(parseVaultPayload('AIzaLegacyKey123456'), {
    apiKey: 'AIzaLegacyKey123456',
  });
});
