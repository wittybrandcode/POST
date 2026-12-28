import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseBingCopyright,
  parseBingFeed,
  parseWikimediaFeed,
  stripHtmlTags,
} from './studioBackdrops';

test('stripHtmlTags removes tags and decodes safe HTML entities', () => {
  const raw =
    '<a href="https://commons.wikimedia.org/wiki/User:Test">Jane &amp; John</a> <span>&copy; 2026</span><script>alert(1)</script>';
  assert.equal(stripHtmlTags(raw), 'Jane & John © 2026');
});

test('parseBingCopyright splits caption and photographer credit cleanly', () => {
  const parsed = parseBingCopyright(
    'Golden dunes at sunset, Algeria (© Ahmed Benali / Getty Images)',
  );
  assert.equal(parsed.caption, 'Golden dunes at sunset, Algeria');
  assert.equal(parsed.credit, 'Ahmed Benali / Getty Images');
});

test('parseBingFeed accepts valid https Bing photos and rejects unsafe links', () => {
  const feed = {
    images: [
      {
        startdate: '20261226',
        url: '/th?id=OHR.Sahara_EN-US123456_1920x1080.jpg&pid=hp',
        title: 'Sahara Dusk',
        copyright: 'Dunes in Hoggar (© Photographer Name / Agency)',
        copyrightlink: 'https://www.bing.com/search?q=Hoggar',
      },
      {
        startdate: '20261225',
        url: 'https://evil.example.com/tracker.jpg',
        title: 'Bad Host',
        copyright: 'Bad (© Nobody)',
        copyrightlink: 'javascript:alert(1)',
      },
    ],
  };

  const items = parseBingFeed(feed, 6);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'bing_20261226');
  assert.equal(items[0].titleAr, 'Sahara Dusk');
  assert.equal(items[0].photographer, 'Photographer Name / Agency');
  assert.equal(items[0].sourceLabel, 'Bing');
  assert.equal(items[0].sourceType, 'bing');
  assert.ok(items[0].imageUrl?.startsWith('https://www.bing.com/th?id=OHR.Sahara'));
  assert.equal(items[0].pageUrl, 'https://www.bing.com/search?q=Hoggar');
});

test('parseWikimediaFeed keeps landscape featured photos and strips HTML from Artist', () => {
  const feed = {
    query: {
      pages: {
        '101': {
          pageid: 101,
          title: 'File:Atlas_Mountains_Morning.jpg',
          imageinfo: [
            {
              thumburl:
                'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Atlas.jpg/1920px-Atlas.jpg',
              descriptionurl:
                'https://commons.wikimedia.org/wiki/File:Atlas_Mountains_Morning.jpg',
              mime: 'image/jpeg',
              width: 3000,
              height: 2000,
              extmetadata: {
                Artist: { value: '<a href="https://commons.wikimedia.org">Karim Djamel</a>' },
                ObjectName: { value: 'Atlas Morning Mist' },
                LicenseShortName: { value: 'CC BY-SA 4.0' },
              },
            },
          ],
        },
        '102': {
          pageid: 102,
          title: 'File:Vertical_Tower.jpg',
          imageinfo: [
            {
              thumburl:
                'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/Tower.jpg/1200px-Tower.jpg',
              mime: 'image/jpeg',
              width: 1200,
              height: 1800,
            },
          ],
        },
        '103': {
          pageid: 103,
          title: 'File:Logo_Example.png',
          imageinfo: [
            {
              thumburl: 'https://upload.wikimedia.org/wikipedia/commons/c/c3/Logo.png',
              mime: 'image/png',
              width: 2000,
              height: 1000,
            },
          ],
        },
      },
    },
  };

  const items = parseWikimediaFeed(feed, 6);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'wiki_101');
  assert.equal(items[0].titleAr, 'Atlas Morning Mist');
  assert.equal(items[0].photographer, 'Karim Djamel');
  assert.equal(items[0].license, 'CC BY-SA 4.0');
  assert.equal(items[0].sourceLabel, 'Wikimedia');
  assert.equal(items[0].sourceType, 'wikimedia');
});
