import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptSecretWithPassphrase,
  encryptSecretWithPassphrase,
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

test('decryptSecretWithPassphrase rejects wrong passphrase and short passphrases', async () => {
  await assert.rejects(() => encryptSecretWithPassphrase('sk-test', '123'));
  const envelope = await encryptSecretWithPassphrase('sk-test-value', 'CorrectPass1');
  await assert.rejects(() => decryptSecretWithPassphrase(envelope, 'WrongPass2'));
});
