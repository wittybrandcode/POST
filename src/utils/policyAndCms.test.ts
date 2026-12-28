import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePolicyPackManifest } from './policyPack.ts';
import {
  buildGhostPayload,
  buildNewsMlG2Xml,
  buildWebhookPayload,
  buildWordPressPayload,
  isSafeCmsEndpointUrl,
} from './cmsConnectors.ts';

test('validatePolicyPackManifest accepts valid manifests and rejects unsafe paths/URLs', () => {
  const valid = validatePolicyPackManifest({
    packId: 'agency-pack',
    version: '1.2.0',
    organizationName: 'وكالة أنباء نموذجية',
    brandShortName: 'POST',
    accentHex: '#F40009',
    defaultLanguage: 'ar',
    constitutionDir: 'constitution',
    lexiconDir: 'lexicon',
    requireHumanApprovalBeforePublish: true,
    tierASources: [
      { id: 'un', label: 'UN', host: 'un.org', rssUrl: 'https://news.un.org/feed.xml' },
    ],
  });
  assert.equal(valid.ok, true);

  const unsafe = validatePolicyPackManifest({
    packId: 'BAD PACK',
    version: '1.0',
    organizationName: '',
    brandShortName: 'X',
    accentHex: 'red',
    defaultLanguage: 'de',
    constitutionDir: '../etc',
    lexiconDir: 'lex',
    requireHumanApprovalBeforePublish: 'yes',
    tierASources: [],
  });
  assert.equal(unsafe.ok, false);
});

test('CMS connector builders emit structured payloads and reject private endpoints', () => {
  assert.equal(isSafeCmsEndpointUrl('https://cms.example.org/wp-json/wp/v2/posts'), true);
  assert.equal(isSafeCmsEndpointUrl('http://cms.example.org/posts'), false);
  assert.equal(isSafeCmsEndpointUrl('https://127.0.0.1/hook'), false);
  assert.equal(isSafeCmsEndpointUrl('https://192.168.1.5/hook'), false);

  const article = {
    id: 'art-42',
    headline: 'عنوان الخبر & تفاصيل',
    summary: 'ملخص موجز',
    htmlBody: '<p>المتن</p>',
    tags: ['اقتصاد', 'طاقة'],
    authorName: 'هيئة التحرير',
    contentHash: 'abc123',
  };
  assert.equal(buildWordPressPayload(article, 'draft').status, 'draft');
  assert.equal((buildGhostPayload(article).posts as unknown[]).length, 1);
  assert.equal(buildWebhookPayload(article).event, 'article.approved');
  const xml = buildNewsMlG2Xml(article);
  assert.ok(xml.includes('NewsML-G2'));
  assert.ok(xml.includes('&amp;'));
});
