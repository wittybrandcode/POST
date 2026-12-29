import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFirebaseAuthErrorAr } from './firebaseAuthError';

test('formatFirebaseAuthErrorAr suppresses user-cancelled popups', () => {
  assert.equal(formatFirebaseAuthErrorAr('auth/popup-closed-by-user'), null);
  assert.equal(formatFirebaseAuthErrorAr('auth/cancelled-popup-request'), null);
});

test('formatFirebaseAuthErrorAr returns desktop-specific guidance for unauthorized-domain and WebView failures', () => {
  const unauthDesktop = formatFirebaseAuthErrorAr('auth/unauthorized-domain', true);
  assert.ok(unauthDesktop?.includes('localhost'));
  assert.ok(unauthDesktop?.includes('Authorized Domains'));

  const unsupported = formatFirebaseAuthErrorAr(
    'auth/operation-not-supported-in-this-environment',
    true,
  );
  assert.ok(unsupported?.includes('WebView'));

  const internalDesktop = formatFirebaseAuthErrorAr('auth/internal-error', true);
  assert.ok(internalDesktop?.includes('WebView'));

  const invalidCred = formatFirebaseAuthErrorAr('auth/invalid-credential', true);
  assert.ok(invalidCred?.includes('Google'));
});

test('formatFirebaseAuthErrorAr preserves explicit error codes for diagnostics', () => {
  assert.ok(formatFirebaseAuthErrorAr('auth/popup-blocked')?.includes('النوافذ المنبثقة'));
  assert.ok(formatFirebaseAuthErrorAr('auth/network-request-failed')?.includes('الإنترنت'));
  assert.ok(formatFirebaseAuthErrorAr('auth/custom-failure')?.includes('auth/custom-failure'));
});
