import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import ejs from 'ejs';
import app from '../src/app.js';
import { feeForCountry, site } from '../src/config.js';
import { manuscriptTemplate } from '../src/documents.js';
import { isAllowedManuscript } from '../src/uploads.js';
import { paystackKeysMatch, toMinorUnits, verifyPaystackSignature } from '../src/payments.js';
import { generateArticlePdf } from '../src/article-pdf.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('home page introduces JAID and shows the call for papers, not sample articles', async () => {
  const response = await fetch(baseUrl);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Call for Papers/);
  assert.match(html, /real-world African issues/);
  assert.match(html, /Quarterly · Open access/);
  assert.doesNotMatch(html, /Diamond Open Access|Diamond open access/i);
  assert.match(html, /Subject areas/);
  assert.match(html, /How to submit/);
  assert.match(html, /Fees/);
  assert.match(html, /href="\/" aria-current="page"/);
  assert.match(html, /<details class="site-menu">/);
  assert.doesNotMatch(html, /Article title goes here|Second article title|0000-0000/);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
});

test('public information and policy pages render without placeholder links', async () => {
  const paths = [
    '/about', '/editorial-board', '/author-guidelines', '/fees', '/contact',
    '/policies', '/policies/peer-review', '/policies/ethics',
    '/policies/copyright', '/policies/corrections', '/policies/archiving',
    '/policies/ai-use', '/policies/privacy', '/policies/fee-waivers', '/submit'
  ];
  for (const path of paths) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should render`);
    const html = await response.text();
    assert.match(html, /<title>/, `${path} should have a page title`);
    assert.doesNotMatch(html, /href="#"/, `${path} should not contain inert placeholder links`);
    if (path === '/about') assert.match(html, /href="\/about" aria-current="page"/);
    if (path === '/policies/peer-review') assert.match(html, /href="\/policies" aria-current="page"/);
  }
});

test('global theme defines the requested palette and styles shared pages', async () => {
  const response = await fetch(`${baseUrl}/style.css`);
  const css = await response.text();
  assert.equal(response.status, 200);
  for (const color of ['#1F2A6B', '#B4472B', '#E3A62F', '#1E6B4F', '#FBF7F0']) {
    assert.ok(css.includes(color), `theme should define ${color}`);
  }
  assert.match(css, /\.site-menu/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /home-card/);
});

test('fees remain non-payable for USD until configured', async () => {
  assert.deepEqual(feeForCountry('Nigeria'), { currency: 'NGN', amount: 7000 });
  assert.deepEqual(feeForCountry('Kenya'), { currency: 'USD', amount: null });
  const response = await fetch(`${baseUrl}/fees`);
  const html = await response.text();
  assert.match(html, /USD fee to be announced/);
  assert.doesNotMatch(html, /\/pay\//);
});

test('author downloads are available and the generated template is a valid Word file', async () => {
  const generated = await manuscriptTemplate();
  assert.equal(await isAllowedManuscript({
    originalname: 'template.docx',
    buffer: generated
  }), true);

  for (const path of ['/downloads/anonymisation-checklist.txt', '/downloads/author-agreement.txt']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should download`);
  }
  const template = await fetch(`${baseUrl}/downloads/manuscript-template.docx`);
  assert.equal(template.status, 200);
  assert.equal(template.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(await isAllowedManuscript({
    originalname: 'jaid-manuscript-template.docx',
    buffer: Buffer.from(await template.arrayBuffer())
  }), true);
});

test('manuscript validation rejects mislabeled or malformed files', async () => {
  const invalid = Buffer.from('not a Word document');
  assert.equal(await isAllowedManuscript({ originalname: 'fake.docx', buffer: invalid }), false);
  assert.equal(await isAllowedManuscript({ originalname: 'fake.doc', buffer: invalid }), false);
  assert.equal(await isAllowedManuscript({ originalname: 'fake.pdf', buffer: invalid }), false);
});

test('robots and configured unknowns do not publish invented journal data', async () => {
  assert.equal(site.issn, null);
  assert.equal(site.contactEmail, null);
  const robots = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.match(robotsText, /Disallow: \/editor/);
  assert.doesNotMatch(robotsText, /Sitemap:.*localhost/);
  const missing = await fetch(`${baseUrl}/does-not-exist`);
  assert.equal(missing.status, 404);
});

test('home page internal links resolve or reach a database-backed page', async () => {
  const html = await (await fetch(baseUrl)).text();
  const links = [...html.matchAll(/href="(\/[^"#]*)"/g)].map((match) => match[1]);
  assert.ok(links.length > 0);
  for (const link of new Set(links)) {
    const response = await fetch(`${baseUrl}${link}`);
    assert.notEqual(response.status, 404, `${link} should not be a broken link`);
    if (!process.env.DATABASE_URL && ['/current-issue', '/archive'].includes(link)) {
      assert.equal(response.status, 503, `${link} should report the missing database, not fake empty content`);
    } else {
      assert.ok(response.status < 500, `${link} should respond successfully`);
    }
  }
});

test('submission form creates a CSRF token only on the form and rejects invalid tokens', async () => {
  const response = await fetch(`${baseUrl}/submit`);
  const html = await response.text();
  const token = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(token);
  assert.ok(cookie);
  const invalid = await fetch(`${baseUrl}/submit`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: '_csrf=invalid'
  });
  assert.equal(invalid.status, 403);
});

test('all server-rendered templates compile', async () => {
  async function findTemplates(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const paths = await Promise.all(entries.map((entry) => {
      const fullPath = path.join(directory, entry.name);
      return entry.isDirectory() ? findTemplates(fullPath) : [fullPath];
    }));
    return paths.flat().filter((file) => file.endsWith('.ejs'));
  }

  const templates = await findTemplates(new URL('../views/', import.meta.url).pathname);
  for (const template of templates) {
    const source = await readFile(template, 'utf8');
    assert.doesNotThrow(() => ejs.compile(source), `${template} should compile`);
  }
});

test('Paystack helpers enforce matching test/live keys, signatures, and exact minor units', async () => {
  assert.equal(paystackKeysMatch('test', 'sk_test_example', 'pk_test_example'), true);
  assert.equal(paystackKeysMatch('live', 'sk_test_example', 'pk_test_example'), false);
  assert.equal(paystackKeysMatch('live', 'sk_live_example', 'pk_live_example'), true);
  assert.equal(paystackKeysMatch('other', 'sk_live_example', 'pk_live_example'), false);
  assert.equal(toMinorUnits(7000, 'NGN'), 700000);
  assert.equal(toMinorUnits(12.34, 'USD'), 1234);
  assert.throws(() => toMinorUnits(null, 'USD'));

  const secret = 'test-webhook-secret';
  const body = Buffer.from('{"event":"charge.success"}');
  const signature = crypto.createHmac('sha512', secret).update(body).digest('hex');
  assert.equal(verifyPaystackSignature(body, signature, secret), true);
  const changedSignature = `${signature[0] === '0' ? '1' : '0'}${signature.slice(1)}`;
  assert.equal(verifyPaystackSignature(body, changedSignature, secret), false);
  assert.equal(verifyPaystackSignature(Buffer.from('different'), signature, secret), false);
});

test('article PDF embeds Unicode text mappings for searchable text', async () => {
  const pdf = await generateArticlePdf({
    title: 'African scholarship',
    authors: [{ name: 'Test Author' }],
    abstract: 'A test abstract.',
    body: 'Yorùbá text: ẹ̀wẹ́.\n\nአማርኛ ፅሁፍ.',
    keywords: 'test',
    volume: 1,
    number: 1,
    year: 2026
  }, 'JAID Test Journal');
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.includes(Buffer.from('/ToUnicode')), 'PDF should include a text-to-Unicode map for extraction');
  assert.ok(pdf.includes(Buffer.from('DejaVuSans')), 'PDF should embed the Unicode font');
});
