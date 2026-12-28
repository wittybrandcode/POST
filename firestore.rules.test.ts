import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

/**
 * Static invariant & Dirty Dozen coverage verifier for firestore.rules.
 * Ensures the deployed ruleset enforces all Eight Pillars and matches
 * every collection declared in firebase-blueprint.json.
 */
test('firestore.rules exists, uses rules_version 2, and starts with default-deny catch-all', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(
    rules,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/,
  );
});

test('covers every collection in firebase-blueprint.json', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const segment = collectionPath.split('/').filter(Boolean).slice(-2, -1)[0];
    assert.ok(
      rules.includes(`match /${segment}/`),
      `Missing match block for collection segment "${segment}" (${collectionPath})`,
    );
  }
});

test('enforces verified owner isolation, no blanket signed-in reads, and secure list queries', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /incoming\(\)\.email\s*==\s*request\.auth\.token\.email/);
  assert.doesNotMatch(rules, /allow\s+(read|get|list)\s*:\s*if\s*isSignedIn\(\)\s*;/);

  const listMatches = rules.match(/allow list:[^;]+;/g) ?? [];
  assert.ok(listMatches.length >= 3, 'Expected list rules for users, sessions, and messages');
  for (const stmt of listMatches) {
    assert.ok(
      stmt.includes('if false') || stmt.includes('resource.data.ownerId == request.auth.uid'),
      `Insecure list rule detected: ${stmt}`,
    );
  }
});

test('blocks Dirty Dozen attack vectors via validation helpers, bounds, timestamps, and Master Gate', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');

  // Identity spoofing & path poisoning
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /\^\[a-zA-Z0-9_\\\\-\]\+\$/);
  assert.match(rules, /data\.ownerId == request\.auth\.uid/);

  // Shadow fields & ghost field updates
  assert.ok(rules.includes('keys().hasAll('));
  assert.ok(rules.includes('keys().hasOnly('));
  assert.ok(rules.includes('affectedKeys().hasOnly('));

  // Immutable fields & server timestamps
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // Resource exhaustion & array bomb guards
  assert.match(rules, /data\.text\.size\(\)\s*<=\s*200000/);
  assert.match(rules, /data\.attachmentNames\.size\(\)\s*<=\s*5/);
  assert.match(rules, /data\.disabledRuleIds\.size\(\)\s*<=\s*200/);
  assert.match(rules, /data\.content\.size\(\)\s*<=\s*120000/);

  // Master Gate relational checks for subcollections
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(
    rules,
    /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/sessions\/\$\(sessionId\)\)/,
  );
});

test('every allow update block invokes its entity validation helper', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const updateBlocks = rules.match(/allow update:[\s\S]*?;/g) ?? [];
  assert.equal(updateBlocks.length, 6, 'Expected exactly 6 update blocks');
  for (const block of updateBlocks) {
    assert.match(
      block,
      /isValid(UserProfile|ArchivedSession|ArchivedMessage|RulesState|CustomRuleDoc|EditedRuleDoc)\(incoming\(\)/,
      `Update block missing validation helper: ${block}`,
    );
  }
});
