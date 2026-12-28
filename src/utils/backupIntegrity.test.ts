import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSignedBackupEnvelope,
  validateBackupEnvelope,
} from './backupIntegrity.ts';

test('createSignedBackupEnvelope strips nested secrets and validates cleanly', async () => {
  const envelope = await createSignedBackupEnvelope({
    sessions: [{ id: 's1', title: 'تقرير', apiKey: 'AIzaSecret1234567890' }],
    apiKey: 'top-secret',
    byok: { enabled: true },
  });
  assert.equal('apiKey' in envelope.payload, false);
  assert.equal('byok' in envelope.payload, false);
  assert.equal(
    'apiKey' in (envelope.payload.sessions[0] as Record<string, unknown>),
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
