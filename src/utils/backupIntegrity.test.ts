import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSignedBackupEnvelope,
  validateBackupEnvelope,
} from './backupIntegrity.ts';

test('createSignedBackupEnvelope strips nested secrets and validates cleanly', async () => {
  const envelope = await createSignedBackupEnvelope({
    sessions: [{ id: 's1', title: 'تقرير', apiKey: 'AIzaSecret1234567890' }],
    profiles: [{ label: 'Gemini', apiKey: 'AIzaProfileSecret' }],
    apiKey: 'top-secret',
    byok: { enabled: true },
    post_byok_encrypted_vault_v1: { ciphertextBase64: 'abc' },
    post_key_health_v1: { fp: { status: 'verified' } },
    'x-byok-key': 'header-secret',
    passphrase: 'vault-password',
  });
  assert.equal('apiKey' in envelope.payload, false);
  assert.equal('byok' in envelope.payload, false);
  assert.equal('post_byok_encrypted_vault_v1' in envelope.payload, false);
  assert.equal('post_key_health_v1' in envelope.payload, false);
  assert.equal('x-byok-key' in envelope.payload, false);
  assert.equal('passphrase' in envelope.payload, false);
  assert.equal(
    'apiKey' in (envelope.payload.sessions[0] as Record<string, unknown>),
    false,
  );
  assert.equal(
    'apiKey' in (envelope.payload.profiles[0] as Record<string, unknown>),
    false,
  );

  const check = await validateBackupEnvelope(envelope);
  assert.equal(check.ok, true);
});

test('validateBackupEnvelope rejects tampered payloads and wrong schema versions', async () => {
  const envelope = await createSignedBackupEnvelope({ count: 1 });
  const tampered = { ...envelope, payload: { count: 999 } };
  const badHash = await validateBackupEnvelope(tampered);
  assert.equal(badHash.ok, false);

  const badVersion = await validateBackupEnvelope({
    ...envelope,
    schemaVersion: 99,
  });
  assert.equal(badVersion.ok, false);
});
