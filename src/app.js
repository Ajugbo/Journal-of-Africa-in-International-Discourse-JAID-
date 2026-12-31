import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { site, publicBaseUrl, feeForCountry, feeForCurrency } from './config.js';
import { getPool, query } from './db.js';
import { assertMailConfigured, sendMail } from './mail.js';
import { manuscriptDownloadUrl, removeManuscript, saveManuscript, assertStorageConfigured } from './storage.js';
import { isAllowedManuscript, safeOriginalFilename } from './uploads.js';
import { manuscriptTemplate } from './documents.js';
import { getPolicies } from './policies.js';
import { paystackKeysMatch, toMinorUnits, verifyPaystackSignature } from './payments.js';
import { generateArticlePdf } from './article-pdf.js';
import { createPageContent, flatFieldValues, listEditablePages, validatePageFields } from './page-content.js';

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const policies = getPolicies(site);
const pageDefaults = createPageContent(site);
const pgSession = connectPgSimple(session);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 20, fieldSize: 20_000 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, extension === '.doc' || extension === '.docx');
  }
});

const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 4,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Too many submission attempts. Please try again later.'
});

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(root, '..', 'views'));
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use(express.raw({ type: 'application/json', limit: '64kb' }));
app.use(express.urlencoded({ extended: false, limit: '3mb' }));

const sessionOptions = {
  name: 'jaid.sid',
  secret: process.env.SESSION_SECRET || 'development-only-secret-change-this',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
};
if (process.env.DATABASE_URL) {
  sessionOptions.store = new pgSession({
    pool: getPool(),
    createTableIfMissing: true,
    tableName: 'user_sessions'
  });
} else if (process.env.NODE_ENV === 'production') {
  throw new Error('DATABASE_URL is required in production.');
}
app.use(session(sessionOptions));

app.use(['/editor', '/pay'], (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.csrfToken = '';
  const needsFormToken = req.method === 'GET' &&
    (req.path === '/submit' || req.path === '/editor/login' ||
     req.path.startsWith('/editor/') || req.path.startsWith('/pay/'));
  if (needsFormToken) {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    res.locals.csrfToken = req.session.csrfToken;
  }
  next();
});
app.use(express.static(path.join(root, '..', 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0,
  dotfiles: 'deny',
  index: false
}));

function renderPage(res, next, view, data = {}, status = 200) {
  const pageData = { site, ...data };
  res.render(`pages/${view}`, pageData, (error, bodyHtml) => {
    if (error) return next(error);
    res.render('layout', {
      site,
      title: data.title || site.name,
      description: data.description || site.description,
      bodyHtml,
      articleMeta: data.articleMeta || null
    }, (layoutError, html) => {
      if (layoutError) return next(layoutError);
      res.status(status).send(html);
    });
  });
}

function requireCsrf(req, res, next) {
  const sent = req.body?._csrf;
  const expected = req.session.csrfToken;
  if (typeof sent !== 'string' || !/^[a-f0-9]{64}$/.test(sent) ||
      typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) ||
      !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
    return res.status(403).send('Invalid or expired form token. Reload the form and try again.');
  }
  next();
}

function requireEditor(req, res, next) {
  if (req.session.editorAuthenticated) return next();
  return res.redirect('/editor/login');
}

function escapeLike(text) {
  return text.replace(/[!%_]/g, '!$&');
}

function cleanText(value, maxLength = 10_000) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validSlug(value) {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
}

async function loadPageContent(pageKey) {
  const defaults = pageDefaults[pageKey];
  if (!defaults) throw new Error(`Unknown editable page: ${pageKey}`);
  if (!process.env.DATABASE_URL) return defaults;
  const { rows } = await query('SELECT content FROM page_content WHERE page_key = $1', [pageKey]);
  if (!rows[0]) return defaults;
  return {
    ...defaults,
    fields: validatePageFields(defaults, flatFieldValues(rows[0].content))
  };
}

function postedPageFields(body) {
  return Object.fromEntries(Object.entries(body)
    .filter(([key]) => key.startsWith('field.'))
    .map(([key, value]) => [key.slice('field.'.length), value]));
}

function editablePage(pageKey) {
  return Object.hasOwn(pageDefaults, pageKey) ? pageDefaults[pageKey] : null;
}

function normalizeAuthors(value) {
  let authors;
  try {
    authors = JSON.parse(value);
  } catch {
    throw new Error('Authors must be valid JSON and contain at least one author object with a name.');
  }
  if (!Array.isArray(authors) || authors.length > 30 || authors.some((author) =>
    !author || typeof author.name !== 'string' || !author.name.trim() ||
    ['name', 'institution', 'orcid'].some((key) => author[key] !== undefined && typeof author[key] !== 'string')
  )) {
    throw new Error('Provide an array of author objects with a name and optional institution and ORCID URL.');
  }
  for (const author of authors) {
    if (author.orcid && !/^https:\/\/orcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(author.orcid)) {
      throw new Error('ORCID URLs must use the https://orcid.org/ address and a valid ORCID identifier.');
    }
  }
  return authors.map(({ name, institution = '', orcid = '' }) => ({
    name: name.trim().slice(0, 200),
    institution: institution.trim().slice(0, 200),
    orcid
  }));
}

app.get('/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    res.status(error.status || 503).json({ status: 'unavailable' });
  }
});

app.get('/', async (_req, res, next) => {
  try {
    renderPage(res, next, 'home', { content: await loadPageContent('home'), title: site.name });
  } catch (error) {
    next(error);
  }
});

for (const [route, view, key] of [
  ['/about', 'about', 'about'],
  ['/editorial-board', 'editorial-board', 'editorial-board'],
  ['/author-guidelines', 'guidelines', 'author-guidelines'],
  ['/fees', 'fees', 'fees'],
  ['/contact', 'contact', 'contact']
]) {
  app.get(route, async (_req, res, next) => {
    try {
      const content = await loadPageContent(key);
      renderPage(res, next, view, { content, title: content.title });
    } catch (error) {
      next(error);
    }
  });
}

async function fetchCurrentIssue() {
  const result = site.currentIssueId
    ? await query('SELECT * FROM issues WHERE id = $1 AND published = TRUE', [site.currentIssueId])
    : await query('SELECT * FROM issues WHERE published = TRUE ORDER BY year DESC, number DESC, published_at DESC LIMIT 1');
  return result.rows[0] || null;
}

app.get('/current-issue', async (_req, res, next) => {
  try {
    const content = await loadPageContent('current-issue');
    const issue = await fetchCurrentIssue();
    const articles = issue
      ? (await query('SELECT * FROM articles WHERE issue_id = $1 AND published = TRUE ORDER BY published_at, id', [issue.id])).rows
      : [];
    renderPage(res, next, 'current-issue', { content, issue, articles, title: content.title });
  } catch (error) {
    next(error);
  }
});

app.get('/archive', async (req, res, next) => {
  try {
    const content = await loadPageContent('archive');
    const search = cleanText(req.query.q, 100);
    const parameters = [];
    let filter = '';
    if (search) {
      parameters.push(`%${escapeLike(search)}%`);
      filter = "AND (a.title ILIKE $1 ESCAPE '!' OR a.abstract ILIKE $1 ESCAPE '!' OR a.keywords ILIKE $1 ESCAPE '!')";
    }
    const issues = (await query('SELECT * FROM issues WHERE published = TRUE ORDER BY year DESC, number DESC, published_at DESC')).rows;
    const articles = (await query(
      `SELECT a.* FROM articles a JOIN issues i ON i.id = a.issue_id
       WHERE a.published = TRUE AND i.published = TRUE ${filter}
       ORDER BY i.year DESC, i.number DESC, a.published_at, a.id`,
      parameters
    )).rows;
    const mapped = issues.map((issue) => ({
      ...issue,
      articles: articles.filter((article) => article.issue_id === issue.id)
    })).filter((issue) => !search || issue.articles.length);
    renderPage(res, next, 'archive', { content, issues: mapped, search, title: content.title });
  } catch (error) {
    next(error);
  }
});

app.get('/issues/:slug', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM issues WHERE slug = $1 AND published = TRUE', [req.params.slug]);
    if (!rows[0]) return renderPage(res, next, 'not-found', { title: 'Page not found' }, 404);
    const articles = (await query('SELECT * FROM articles WHERE issue_id = $1 AND published = TRUE ORDER BY published_at, id', [rows[0].id])).rows;
    renderPage(res, next, 'issue', { issue: rows[0], articles, title: rows[0].title });
  } catch (error) {
    next(error);
  }
});

function articleCitationDate(article) {
  if (!article.published_at) return '';
  return new Date(article.published_at).toISOString().slice(0, 10).replaceAll('-', '/');
}

app.get('/articles/:slug/', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.*, i.volume, i.number, i.year FROM articles a
       JOIN issues i ON i.id = a.issue_id AND i.published = TRUE
       WHERE a.slug = $1 AND a.published = TRUE`,
      [req.params.slug]
    );
    const article = result.rows[0];
    if (!article) return renderPage(res, next, 'not-found', { title: 'Page not found' }, 404);
    const issue = article.volume ? article : null;
    const articleMeta = {
      title: article.title,
      authors: article.authors || [],
      journalTitle: site.name,
      journalAbbrev: site.acronym,
      issn: site.issn,
      date: articleCitationDate(article),
      volume: article.volume,
      number: article.number,
      firstPage: article.first_page,
      lastPage: article.last_page,
      doi: article.doi,
      abstractUrl: `${publicBaseUrl}/articles/${article.slug}/`,
      pdfUrl: `${publicBaseUrl}/articles/${article.slug}/article.pdf`,
      language: article.language || 'en'
    };
    renderPage(res, next, 'article', {
      article, issue, title: article.title, description: article.abstract, articleMeta
    });
  } catch (error) {
    next(error);
  }
});

app.get('/articles/:slug/article.pdf', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT a.*, i.volume, i.number, i.year FROM articles a
       JOIN issues i ON i.id = a.issue_id AND i.published = TRUE
       WHERE a.slug = $1 AND a.published = TRUE`,
      [req.params.slug]
    );
    const article = rows[0];
    if (!article) return res.status(404).send('Not found.');
    const buffer = await generateArticlePdf(article, site.name);
    res.type('application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${article.slug}.pdf"`);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

app.get('/policies/:slug', (req, res, next) => {
  const pageKey = `policy:${req.params.slug}`;
  if (!editablePage(pageKey)) return renderPage(res, next, 'not-found', { title: 'Page not found' }, 404);
  loadPageContent(pageKey).then((content) => {
    renderPage(res, next, 'policy', { policy: content.fields, title: content.fields.title });
  }).catch(next);
});
app.get('/policies', async (_req, res, next) => {
  try {
    const policyList = await Promise.all(Object.keys(policies).map(async (slug) => ({
      slug,
      title: (await loadPageContent(`policy:${slug}`)).fields.title
    })));
    renderPage(res, next, 'policies', { policyList, title: 'Journal policies' });
  } catch (error) {
    next(error);
  }
});

app.get('/downloads/manuscript-template.docx', async (_req, res, next) => {
  try {
    const buffer = await manuscriptTemplate();
    res.type('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="jaid-manuscript-template.docx"');
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

app.get('/robots.txt', (_req, res) => {
  const sitemap = site.baseUrl ? `Sitemap: ${publicBaseUrl}/sitemap.xml\n` : '';
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /editor\nDisallow: /pay/\nDisallow: /submissions/\n${sitemap}`);
});

app.get('/sitemap.xml', async (_req, res, next) => {
  try {
    if (!site.baseUrl) {
      return res.status(503).type('text/plain').send('Set baseUrl in config/site.json to the public HTTPS site URL before serving a sitemap.');
    }
    const issues = (await query('SELECT slug, published_at FROM issues WHERE published = TRUE')).rows;
    const articles = (await query(
      `SELECT a.slug, a.published_at FROM articles a JOIN issues i ON i.id = a.issue_id
       WHERE a.published = TRUE AND i.published = TRUE`
    )).rows;
    const urls = [
      '/',
      '/about',
      '/editorial-board',
      '/current-issue',
      '/archive',
      '/author-guidelines',
      '/fees',
      '/contact',
      '/policies',
      ...Object.keys(policies).map((slug) => `/policies/${slug}`),
      ...issues.map((issue) => `/issues/${issue.slug}`),
      ...articles.map((article) => `/articles/${article.slug}/`)
    ];
    const xml = urls.map((url) => `<url><loc>${publicBaseUrl}${url}</loc></url>`).join('');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${xml}</urlset>`);
  } catch (error) {
    next(error);
  }
});

app.get('/submit', async (req, res, next) => {
  try {
    const content = await loadPageContent('submit');
    renderPage(res, next, 'submit', {
      content,
      title: content.title,
      message: cleanText(req.query.message, 300)
    });
  } catch (error) {
    next(error);
  }
});

app.post('/submit', submissionLimiter, upload.single('manuscript'), requireCsrf, async (req, res, next) => {
  let objectKey;
  let submissionSaved = false;
  try {
    const content = await loadPageContent('submit');
    if (req.body.website) {
      return renderPage(res, next, 'submit', {
        content, title: content.title,
        message: 'Submission could not be accepted. Please review the form and try again.'
      }, 400);
    }
    const authorName = cleanText(req.body.author_name, 200);
    const email = cleanText(req.body.email, 254);
    const country = cleanText(req.body.country, 100);
    const institution = cleanText(req.body.institution, 200);
    const file = req.file;
    const declarations = ['original_work', 'interests', 'ethics', 'privacy_consent'];
    if (!authorName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !country ||
        !file || declarations.some((field) => req.body[field] !== 'on')) {
      return renderPage(res, next, 'submit', {
        content, title: content.title,
        message: 'Complete all required fields, declarations, and attach a .doc or .docx manuscript.'
      }, 400);
    }
    if (!(await isAllowedManuscript(file))) {
      return renderPage(res, next, 'submit', {
        content, title: content.title,
        message: 'The uploaded file does not appear to be a valid Word document. Please select a valid .doc or .docx file.'
      }, 400);
    }
    if (file.size === 0) {
      return renderPage(res, next, 'submit', { content, title: content.title, message: 'The selected file is empty.' }, 400);
    }
    assertStorageConfigured();
    assertMailConfigured();
    const fee = feeForCountry(country);
    const reference = `JAID-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    objectKey = `manuscripts/${new Date().getUTCFullYear()}/${crypto.randomUUID()}`;
    const safeName = safeOriginalFilename(file.originalname);
    const contentType = path.extname(safeName).toLowerCase() === '.docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/msword';
    await saveManuscript(objectKey, file.buffer, contentType);
    try {
      await query(
        `INSERT INTO submissions
          (reference, author_name, email, country, institution, manuscript_key, original_filename,
           file_size, declarations, fee_currency, fee_amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [reference, authorName, email, country, institution, objectKey, safeName, file.size,
          JSON.stringify(Object.fromEntries(declarations.map((field) => [field, true]))),
          fee.currency, fee.amount]
      );
      submissionSaved = true;
    } catch (error) {
      await removeManuscript(objectKey);
      objectKey = null;
      throw error;
    }
    try {
      await sendMail({
        to: email,
        subject: `JAID manuscript received: ${reference}`,
        text: `Dear ${authorName},\n\nYour manuscript has been received by ${site.name}.\n\nReference number: ${reference}\n\nThere is no submission fee. If accepted, the journal will contact you about the applicable publication fee.\n\nPlease keep this reference for future correspondence.`
      });
    } catch (emailError) {
      console.error(`Submission confirmation email failed for ${reference}:`, emailError.message);
      return renderPage(res, next, 'submit', {
        content, title: content.title,
        message: `Your manuscript is safely received as ${reference}, but the confirmation email could not be delivered. Please save this reference.`
      }, 202);
    }
    return renderPage(res, next, 'error', {
      title: 'Submission received',
      heading: 'Submission received',
      message: `Thank you. Your manuscript reference is ${reference}. A confirmation email has been sent.`
    }, 201);
  } catch (error) {
    if (objectKey && !submissionSaved) {
      try { await removeManuscript(objectKey); } catch (cleanupError) {
        console.error('Unable to clean up an uncommitted manuscript upload:', cleanupError.message);
      }
    }
    next(error);
  }
});

app.get('/editor/login', (req, res, next) => {
  res.render('editor/login', { csrfToken: req.session.csrfToken, message: null }, (error, html) => {
    if (error) return next(error);
    res.send(html);
  });
});

app.post('/editor/login', rateLimit({
  windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false
}), requireCsrf, async (req, res, next) => {
  try {
    const configured = process.env.EDITOR_PASSWORD;
    const supplied = typeof req.body.password === 'string' ? req.body.password : '';
    if (!configured || configured.startsWith('replace-')) {
      return res.status(503).send('Editor login is not configured.');
    }
    const expected = crypto.createHash('sha256').update(configured).digest();
    const actual = crypto.createHash('sha256').update(supplied).digest();
    if (!crypto.timingSafeEqual(expected, actual)) {
      return res.status(401).render('editor/login', {
        csrfToken: req.session.csrfToken, message: 'Invalid password.'
      });
    }
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.editorAuthenticated = true;
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    req.session.save((error) => error ? next(error) : res.redirect('/editor'));
  } catch (error) {
    next(error);
  }
});

app.post('/editor/logout', requireEditor, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => error ? next(error) : res.redirect('/'));
});

app.get('/editor/pages', requireEditor, async (req, res, next) => {
  try {
    const pageKey = cleanText(req.query.page, 120) || 'home';
    if (!editablePage(pageKey)) return res.status(404).send('Editable page not found.');
    const content = await loadPageContent(pageKey);
    const saved = process.env.DATABASE_URL
      ? (await query('SELECT page_key, content FROM page_content')).rows
      : [];
    const savedPages = new Map(saved.map((row) => [row.page_key, row.content]));
    const pageList = listEditablePages(pageDefaults).map(({ key, title }) => {
      const savedFields = savedPages.get(key);
      return {
        key,
        title: savedFields?.heading || savedFields?.title || title
      };
    });
    const selectedPage = listEditablePages({ [pageKey]: content })[0];
    const history = (await query(
      'SELECT version FROM page_content_revisions WHERE page_key = $1 ORDER BY id DESC LIMIT 1',
      [pageKey]
    )).rows[0];
    res.render('editor/pages', {
      site, csrfToken: req.session.csrfToken, pageList, selectedPage,
      fields: selectedPage.fields, pageKey, undoAvailable: Boolean(history),
      message: cleanText(req.query.message, 300)
    });
  } catch (error) {
    next(error);
  }
});

app.post('/editor/pages/preview', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const pageKey = cleanText(req.body.page_key, 120);
    const defaults = editablePage(pageKey);
    if (!defaults) return res.status(400).send('Select a valid page to preview.');
    const fields = validatePageFields(defaults, postedPageFields(req.body));
    const preview = { ...defaults, fields };
    const title = pageKey.startsWith('policy:') ? fields.title : defaults.title;
    const previewData = { content: preview, title: `Preview: ${title}` };
    const view = pageKey.startsWith('policy:') ? 'policy' : {
      home: 'home',
      about: 'about',
      'editorial-board': 'editorial-board',
      'current-issue': 'current-issue',
      archive: 'archive',
      'author-guidelines': 'guidelines',
      fees: 'fees',
      submit: 'submit',
      contact: 'contact'
    }[pageKey];
    if (!view) return res.status(400).send('This page cannot be previewed.');
    if (pageKey.startsWith('policy:')) previewData.policy = fields;
    if (pageKey === 'current-issue') Object.assign(previewData, { issue: null, articles: [] });
    if (pageKey === 'archive') Object.assign(previewData, { issues: [], search: '' });
    if (pageKey === 'submit') Object.assign(previewData, {
      previewMode: true, csrfToken: req.session.csrfToken, message: null
    });
    renderPage(res, next, view, previewData);
  } catch (error) {
    next(error);
  }
});

app.post('/editor/pages/save', requireEditor, requireCsrf, async (req, res, next) => {
  const pageKey = cleanText(req.body.page_key, 120);
  const defaults = editablePage(pageKey);
  if (!defaults) return res.status(400).send('Select a valid page to edit.');
  let client;
  try {
    const fields = validatePageFields(defaults, postedPageFields(req.body));
    client = await getPool().connect();
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO page_content (page_key, content, version) VALUES ($1, $2::jsonb, 1)
       ON CONFLICT (page_key) DO NOTHING`,
      [pageKey, JSON.stringify(defaults.fields)]
    );
    const current = (await client.query(
      'SELECT content, version FROM page_content WHERE page_key = $1 FOR UPDATE',
      [pageKey]
    )).rows[0];
    await client.query(
      'INSERT INTO page_content_revisions (page_key, content, version) VALUES ($1, $2::jsonb, $3)',
      [pageKey, JSON.stringify(current.content), current.version]
    );
    const updated = await client.query(
      `UPDATE page_content SET content = $1::jsonb, version = version + 1, updated_at = NOW()
       WHERE page_key = $2 RETURNING version`,
      [JSON.stringify(fields), pageKey]
    );
    await client.query(
      `DELETE FROM page_content_revisions WHERE page_key = $1 AND id NOT IN (
        SELECT id FROM page_content_revisions WHERE page_key = $1 ORDER BY id DESC LIMIT 50
      )`,
      [pageKey]
    );
    await client.query('COMMIT');
    res.redirect(`/editor/pages?page=${encodeURIComponent(pageKey)}&message=${encodeURIComponent(`Saved version ${updated.rows[0].version}.`)}`);
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    next(error);
  } finally {
    client?.release();
  }
});

app.post('/editor/pages/undo', requireEditor, requireCsrf, async (req, res, next) => {
  const pageKey = cleanText(req.body.page_key, 120);
  if (!editablePage(pageKey)) return res.status(400).send('Select a valid page to undo.');
  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const current = (await client.query(
      'SELECT version FROM page_content WHERE page_key = $1 FOR UPDATE',
      [pageKey]
    )).rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return res.redirect(`/editor/pages?page=${encodeURIComponent(pageKey)}&message=${encodeURIComponent('There are no saved edits to undo.')}`);
    }
    const previous = (await client.query(
      `SELECT id, content FROM page_content_revisions
       WHERE page_key = $1 ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [pageKey]
    )).rows[0];
    if (!previous) {
      await client.query('ROLLBACK');
      return res.redirect(`/editor/pages?page=${encodeURIComponent(pageKey)}&message=${encodeURIComponent('There are no saved edits to undo.')}`);
    }
    const safePrevious = validatePageFields(pageDefaults[pageKey], flatFieldValues(previous.content));
    await client.query(
      'UPDATE page_content SET content = $1::jsonb, version = version + 1, updated_at = NOW() WHERE page_key = $2',
      [JSON.stringify(safePrevious), pageKey]
    );
    await client.query('DELETE FROM page_content_revisions WHERE id = $1', [previous.id]);
    await client.query('COMMIT');
    res.redirect(`/editor/pages?page=${encodeURIComponent(pageKey)}&message=${encodeURIComponent('Undid the last saved edit.')}`);
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    next(error);
  } finally {
    client?.release();
  }
});

app.get('/editor', requireEditor, async (req, res, next) => {
  try {
    const submissions = (await query('SELECT * FROM submissions ORDER BY created_at DESC LIMIT 200')).rows;
    const issues = (await query('SELECT * FROM issues ORDER BY year DESC, number DESC')).rows;
    const articles = (await query('SELECT * FROM articles ORDER BY created_at DESC LIMIT 200')).rows;
    res.render('editor/dashboard', {
      submissions, issues, articles, csrfToken: req.session.csrfToken,
      message: cleanText(req.query.message, 300), site
    });
  } catch (error) {
    next(error);
  }
});

app.get('/editor/submissions/:id', requireEditor, async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM submissions WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).send('Submission not found.');
    res.render('editor/submission', {
      submission: rows[0], csrfToken: req.session.csrfToken,
      message: cleanText(req.query.message, 300), feeUsd: site.fees.internationalUsd
    });
  } catch (error) {
    next(error);
  }
});

app.get('/editor/submissions/:id/download', requireEditor, async (req, res, next) => {
  try {
    const { rows } = await query('SELECT manuscript_key, original_filename FROM submissions WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).send('Submission not found.');
    const url = await manuscriptDownloadUrl(rows[0].manuscript_key, rows[0].original_filename);
    res.redirect(303, url);
  } catch (error) {
    next(error);
  }
});

app.post('/editor/submissions/:id/update', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const reviewStatus = cleanText(req.body.review_status, 40);
    const country = cleanText(req.body.country, 100);
    const currency = cleanText(req.body.fee_currency, 3);
    const decision = cleanText(req.body.editor_decision, 4000);
    if (!['submitted', 'under_review', 'revision_requested', 'accepted', 'rejected'].includes(reviewStatus) ||
        !country || !['NGN', 'USD'].includes(currency)) {
      return res.status(400).send('Invalid review status, country, or currency.');
    }
    const residenceCurrency = country.toLowerCase() === 'nigeria' ? 'NGN' : 'USD';
    if (currency !== residenceCurrency) {
      return res.status(400).send('The selected fee currency must match the verified country of residence. Correct the country or currency before saving.');
    }
    const amount = feeForCurrency(currency).amount;
    if (reviewStatus === 'accepted') {
      assertMailConfigured();
      if (amount !== null && (!process.env.PAYSTACK_PUBLIC_KEY || !paystackModeIsValid())) {
        const error = new Error('Paystack test/live keys must be configured before sending an acceptance payment link.');
        error.status = 503;
        throw error;
      }
    }
    const current = (await query(
      'SELECT country, fee_currency, payment_status, payment_reference FROM submissions WHERE id = $1',
      [req.params.id]
    )).rows[0];
    if (!current) return res.status(404).send('Submission not found.');
    if (current.payment_status === 'pending' && current.payment_reference &&
        (reviewStatus !== 'accepted' || country !== current.country || currency !== current.fee_currency)) {
      return res.status(409).send('A Paystack transaction is already in progress. Resolve it before changing the decision, residence, or currency.');
    }
    const result = await query(
      `UPDATE submissions SET review_status = $1, country = $2, fee_currency = $3, fee_amount = $4,
       editor_decision = $5, updated_at = NOW()
       WHERE id = $6 RETURNING *`,
      [reviewStatus, country, currency, amount, decision || null, req.params.id]
    );
    const submission = result.rows[0];
    if (!submission) return res.status(404).send('Submission not found.');
    if (reviewStatus === 'accepted') {
      if (submission.payment_status === 'paid') {
        return res.redirect(`/editor/submissions/${submission.id}?message=${encodeURIComponent('Verified payment is already recorded; no new fee link was sent.')}`);
      }
      if (submission.payment_status === 'pending' && submission.payment_reference) {
        return res.redirect(`/editor/submissions/${submission.id}?message=${encodeURIComponent('A Paystack transaction is already in progress; no duplicate fee link was sent.')}`);
      }
      if (amount === null) {
        await query(
          `UPDATE submissions SET payment_status = 'unpaid', payment_reference = NULL,
           payment_link_hash = NULL, payment_link_expires_at = NULL, updated_at = NOW() WHERE id = $1`,
          [submission.id]
        );
        await sendMail({
          to: submission.email,
          subject: `JAID editorial decision: ${submission.reference}`,
          text: `Dear ${submission.author_name},\n\nThe editorial decision for submission ${submission.reference} is: accepted.\n\nThe international publication fee has not yet been announced. No USD payment link has been sent and no payment is due now. The journal will contact you when the fee is set.\n\nThere is no submission fee.`
        });
        return res.redirect(`/editor/submissions/${submission.id}?message=${encodeURIComponent('Acceptance recorded. No USD payment link was sent because the international fee is not set.')}`);
      }
      const token = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await query(
        `UPDATE submissions SET payment_status = 'pending', payment_reference = NULL, payment_link_hash = $1,
         payment_link_expires_at = NOW() + INTERVAL '30 days', updated_at = NOW() WHERE id = $2`,
        [tokenHash, submission.id]
      );
      await sendMail({
        to: submission.email,
        subject: `JAID decision and publication fee: ${submission.reference}`,
        text: `Dear ${submission.author_name},\n\nThe editorial decision for submission ${submission.reference} is: accepted.\n\nThe acceptance fee is ${submission.fee_currency} ${Number(submission.fee_amount).toFixed(2)}. No payment was taken at submission. To pay securely through Paystack, use this private link within 30 days:\n\n${publicBaseUrl}/pay/${token}\n\nPayment is confirmed only after server-side verification.`
      });
    } else if (submission.payment_status !== 'paid') {
      await query(
        `UPDATE submissions SET payment_status = CASE
           WHEN payment_status = 'pending' AND payment_reference IS NOT NULL THEN 'pending' ELSE 'unpaid' END,
         payment_link_hash = NULL,
         payment_link_expires_at = NULL, updated_at = NOW() WHERE id = $1`,
        [submission.id]
      );
    }
    res.redirect(`/editor/submissions/${submission.id}?message=${encodeURIComponent('Submission updated.')}`);
  } catch (error) {
    next(error);
  }
});

app.post('/editor/submissions/:id/payment-status', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const note = cleanText(req.body.note, 1000);
    if (req.body.payment_status !== 'refunded' || !note) {
      return res.status(400).send('Only a completed external refund may be recorded; provide the Paystack refund reference or explanation.');
    }
    const result = await query(
      `UPDATE submissions SET payment_status = 'refunded', payment_admin_note = $1, updated_at = NOW()
       WHERE id = $2 AND payment_status = 'paid' RETURNING id`,
      [note, req.params.id]
    );
    if (!result.rows[0]) return res.status(409).send('Only a verified paid submission can be recorded as refunded.');
    res.redirect(`/editor/submissions/${req.params.id}?message=${encodeURIComponent('Refund recorded. Confirm the refund was completed in Paystack.')}`);
  } catch (error) {
    next(error);
  }
});

app.post('/editor/submissions/:id/reset-payment', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const note = cleanText(req.body.note, 1000);
    if (!note) return res.status(400).send('Record the Paystack status check before resetting an abandoned payment attempt.');
    const result = await query(
      `UPDATE submissions SET payment_status = 'unpaid', payment_reference = NULL,
       payment_admin_note = $1, updated_at = NOW()
       WHERE id = $2 AND payment_status = 'pending' AND payment_reference IS NOT NULL
       RETURNING id`,
      [note, req.params.id]
    );
    if (!result.rows[0]) return res.status(409).send('Only a pending Paystack transaction can be reset.');
    res.redirect(`/editor/submissions/${req.params.id}?message=${encodeURIComponent('Payment attempt reset. Verify the status with Paystack before starting another attempt.')}`);
  } catch (error) {
    next(error);
  }
});

app.post('/editor/issues', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const slug = cleanText(req.body.slug, 120);
    const title = cleanText(req.body.title, 250);
    const volume = Number(req.body.volume);
    const number = Number(req.body.number);
    const year = Number(req.body.year);
    const description = cleanText(req.body.description, 2000);
    if (!validSlug(slug) || !title || !Number.isInteger(volume) || volume < 1 ||
        !Number.isInteger(number) || number < 1 || !Number.isInteger(year) || year < 1900 || year > 2200) {
      return res.status(400).send('Provide a URL-safe slug, title, positive volume and number, and valid year.');
    }
    const published = req.body.published === 'on';
    await query(
      `INSERT INTO issues (slug, title, volume, number, year, description, published, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7 THEN CURRENT_DATE ELSE NULL END)`,
      [slug, title, volume, number, year, description, published]
    );
    res.redirect('/editor?message=' + encodeURIComponent('Issue saved.'));
  } catch (error) {
    next(error);
  }
});

app.post('/editor/issues/:id/publish', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const published = req.body.published === 'true';
    const result = await query(
      `UPDATE issues SET published = $1,
       published_at = CASE WHEN $1 THEN COALESCE(published_at, CURRENT_DATE) ELSE NULL END
       WHERE id = $2 RETURNING id`,
      [published, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).send('Issue not found.');
    res.redirect('/editor?message=' + encodeURIComponent('Issue publication status updated.'));
  } catch (error) {
    next(error);
  }
});

app.post('/editor/articles', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const slug = cleanText(req.body.slug, 120);
    const title = cleanText(req.body.title, 500);
    const abstract = cleanText(req.body.abstract, 10_000);
    const body = cleanText(req.body.body, 200_000);
    const keywords = cleanText(req.body.keywords, 1000);
    const doi = cleanText(req.body.doi, 200);
    const firstPage = cleanText(req.body.first_page, 20);
    const lastPage = cleanText(req.body.last_page, 20);
    const issueId = req.body.issue_id ? Number(req.body.issue_id) : null;
    const authors = normalizeAuthors(req.body.authors || '[]');
    if (!validSlug(slug) || !title || !abstract || !body || !authors.length ||
        (doi && !/^10\.\d{4,9}\/\S+$/i.test(doi)) ||
        (issueId !== null && (!Number.isInteger(issueId) || issueId < 1))) {
      return res.status(400).send('Provide a valid slug, title, abstract, article body, at least one author, valid optional DOI, and issue.');
    }
    const published = req.body.published === 'on';
    if (published && !issueId) return res.status(400).send('Assign an issue before publishing an article.');
    const issue = issueId
      ? (await query('SELECT id FROM issues WHERE id = $1', [issueId])).rows[0]
      : null;
    if (issueId && !issue) return res.status(400).send('The selected issue does not exist.');
    const result = await query(
      `INSERT INTO articles
        (issue_id, slug, title, abstract, keywords, authors, body, doi, first_page, last_page, published, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $11 THEN CURRENT_DATE ELSE NULL END)
       RETURNING id`,
      [issueId, slug, title, abstract, keywords, JSON.stringify(authors), body, doi || null,
        firstPage || null, lastPage || null, published]
    );
    if (published && issueId) {
      await query('UPDATE issues SET published = TRUE, published_at = COALESCE(published_at, CURRENT_DATE) WHERE id = $1', [issueId]);
    }
    res.redirect('/editor?message=' + encodeURIComponent(`Article saved (${result.rows[0].id}).`));
  } catch (error) {
    next(error);
  }
});

app.post('/editor/articles/:id/publish', requireEditor, requireCsrf, async (req, res, next) => {
  try {
    const published = req.body.published === 'true';
    const result = await query(
      `UPDATE articles SET published = $1,
       published_at = CASE WHEN $1 THEN COALESCE(published_at, CURRENT_DATE) ELSE NULL END
       WHERE id = $2 AND (NOT $1 OR issue_id IS NOT NULL) RETURNING id`,
      [published, req.params.id]
    );
    if (!result.rows[0]) return res.status(400).send('Article not found or must be assigned to an issue before publishing.');
    res.redirect('/editor?message=' + encodeURIComponent('Article publication status updated.'));
  } catch (error) {
    next(error);
  }
});

function paystackModeIsValid() {
  return paystackKeysMatch(
    process.env.PAYSTACK_MODE || 'test',
    process.env.PAYSTACK_SECRET_KEY,
    process.env.PAYSTACK_PUBLIC_KEY
  );
}

app.get('/pay/:token', (req, res, next) => {
  const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
  query(
    `SELECT reference, fee_currency, fee_amount, email, payment_reference FROM submissions
     WHERE payment_link_hash = $1 AND payment_link_expires_at > NOW()
       AND review_status = 'accepted' AND payment_status <> 'paid'`,
    [tokenHash]
  ).then(({ rows }) => {
    if (!rows[0]) return renderPage(res, next, 'not-found', { title: 'Payment link unavailable' }, 404);
    res.render('payment', {
      csrfToken: req.session.csrfToken,
      reference: rows[0].reference,
      currency: rows[0].fee_currency,
      amount: Number(rows[0].fee_amount),
      message: rows[0].payment_reference
        ? 'A Paystack transaction has already been started for this submission. Contact the journal if it did not complete.'
        : null
    });
  }).catch(next);
});

app.post('/pay/:token', requireCsrf, async (req, res, next) => {
  try {
    const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const { rows } = await query(
      `SELECT id, reference, fee_currency, fee_amount, email FROM submissions
       WHERE payment_link_hash = $1 AND payment_link_expires_at > NOW()
         AND review_status = 'accepted' AND payment_status <> 'paid'`,
      [tokenHash]
    );
    const submission = rows[0];
    if (!submission) return res.status(404).send('Payment link unavailable or expired.');
    if (submission.payment_reference) {
      return res.status(409).render('payment', {
        csrfToken: req.session.csrfToken, reference: submission.reference,
        currency: submission.fee_currency, amount: Number(submission.fee_amount),
        message: 'A Paystack transaction has already been started for this submission. Contact the journal if it did not complete.'
      });
    }
    if (!process.env.PAYSTACK_PUBLIC_KEY || !paystackModeIsValid()) {
      return res.status(503).render('payment', {
        csrfToken: req.session.csrfToken, reference: submission.reference,
        currency: submission.fee_currency, amount: Number(submission.fee_amount),
        message: 'Paystack is not configured in the selected test/live mode.'
      });
    }
    const reference = `JAID-${submission.id}-${crypto.randomBytes(12).toString('hex')}`;
    const reservation = await query(
      `UPDATE submissions SET payment_reference = $1, payment_status = 'pending', updated_at = NOW()
       WHERE id = $2 AND payment_reference IS NULL AND payment_status = 'pending' RETURNING id`,
      [reference, submission.id]
    );
    if (!reservation.rows[0]) {
      return res.status(409).render('payment', {
        csrfToken: req.session.csrfToken, reference: submission.reference,
        currency: submission.fee_currency, amount: Number(submission.fee_amount),
        message: 'A Paystack transaction has already been started for this submission. Contact the journal if it did not complete.'
      });
    }
    let response;
    let result;
    try {
      response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: submission.email,
          amount: toMinorUnits(submission.fee_amount, submission.fee_currency),
          currency: submission.fee_currency,
          reference,
          callback_url: `${publicBaseUrl}/payment/return`
        }),
        signal: AbortSignal.timeout(10_000)
      });
      result = await response.json();
    } catch (error) {
      await query(
        `UPDATE submissions SET payment_reference = NULL, updated_at = NOW()
         WHERE id = $1 AND payment_reference = $2 AND payment_status = 'pending'`,
        [submission.id, reference]
      );
      throw error;
    }
    if (!response.ok || !result.status || !result.data?.authorization_url) {
      await query(
        `UPDATE submissions SET payment_reference = NULL, updated_at = NOW()
         WHERE id = $1 AND payment_reference = $2 AND payment_status = 'pending'`,
        [submission.id, reference]
      );
      console.error('Paystack initialization failed:', result.message || response.status);
      return res.status(502).render('payment', {
        csrfToken: req.session.csrfToken, reference: submission.reference,
        currency: submission.fee_currency, amount: Number(submission.fee_amount),
        message: 'Payment could not be initialized. Please contact the journal.'
      });
    }
    res.redirect(303, result.data.authorization_url);
  } catch (error) {
    next(error);
  }
});

app.get('/payment/return', (_req, res) => {
  res.status(200).type('text/plain').send('Payment status is confirmed only after server-side verification. Keep your submission reference for any payment questions.');
});

app.post('/webhooks/paystack', async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body) || !process.env.PAYSTACK_SECRET_KEY) return res.sendStatus(400);
    const signature = req.get('x-paystack-signature') || '';
    if (!verifyPaystackSignature(req.body, signature, process.env.PAYSTACK_SECRET_KEY)) {
      return res.sendStatus(401);
    }
    const event = JSON.parse(req.body.toString('utf8'));
    if (event.event !== 'charge.success' || typeof event.data?.reference !== 'string') return res.sendStatus(200);
    if (!paystackModeIsValid()) return res.sendStatus(503);
    const { rows } = await query('SELECT * FROM submissions WHERE payment_reference = $1', [event.data.reference]);
    const submission = rows[0];
    if (!submission) return res.sendStatus(404);
    const verificationResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(event.data.reference)}`,
      { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` }, signal: AbortSignal.timeout(10_000) }
    );
    const verified = await verificationResponse.json();
    const transaction = verified.data;
    const expectedAmount = toMinorUnits(submission.fee_amount, submission.fee_currency);
    if (!verificationResponse.ok || !verified.status || transaction?.status !== 'success' ||
        transaction.reference !== submission.payment_reference ||
        transaction.currency !== submission.fee_currency ||
        Number(transaction.amount) !== expectedAmount ||
        transaction.customer?.email?.toLowerCase() !== submission.email.toLowerCase()) {
      console.error('Paystack verification did not match expected payment details for submission:', submission.reference);
      return res.sendStatus(400);
    }
    await query(
      `UPDATE submissions SET payment_status = 'paid', payment_verified_at = NOW(),
       provider_transaction_id = $1, payment_link_hash = NULL, payment_link_expires_at = NULL,
       updated_at = NOW()
       WHERE id = $2 AND payment_reference = $3 AND payment_status = 'pending'`,
      [String(transaction.id), submission.id, submission.payment_reference]
    );
    res.sendStatus(200);
  } catch (error) {
    next(error);
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith('/editor') || req.path.startsWith('/pay/')) {
    return res.status(404).send('Not found.');
  }
  renderPage(res, next, 'not-found', { title: 'Page not found' }, 404);
});

app.use((error, req, res, _next) => {
  const status = error.status || (error instanceof multer.MulterError ? 400 : 500);
  if (status >= 500) console.error('Request failed:', error.message);
  if (req.path.startsWith('/editor') || req.path.startsWith('/pay/')) {
    return res.status(status).send(status >= 500 ? 'The request could not be completed. Check service configuration and logs.' : error.message);
  }
  renderPage(res, () => res.status(status).send('The request could not be completed.'), 'error', {
    title: status >= 500 ? 'Service unavailable' : 'Request could not be completed',
    heading: status >= 500 ? 'Service unavailable' : 'Request could not be completed',
    message: status >= 500
      ? 'A required journal service is temporarily unavailable or not yet configured. Please try again later.'
      : error.message
  }, status);
});

export default app;
