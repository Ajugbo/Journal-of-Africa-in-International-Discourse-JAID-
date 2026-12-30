import 'dotenv/config';
import { site } from './config.js';

function validateProductionConfiguration() {
  const missing = [];
  const requiredEnvironment = [
    'DATABASE_URL', 'SESSION_SECRET', 'EDITOR_PASSWORD',
    'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
    'SMTP_HOST', 'MAIL_FROM', 'PAYSTACK_SECRET_KEY', 'PAYSTACK_PUBLIC_KEY'
  ];
  for (const key of requiredEnvironment) {
    if (!process.env[key]) missing.push(key);
  }
  for (const key of ['DATABASE_URL', 'SESSION_SECRET', 'EDITOR_PASSWORD']) {
    const value = process.env[key] || '';
    if (/^(replace-|your-|change-me)|change-me/i.test(value)) {
      missing.push(`${key} (replace the example value)`);
    }
  }
  if ((process.env.SESSION_SECRET || '').length < 32) missing.push('SESSION_SECRET (at least 32 characters)');
  if ((process.env.EDITOR_PASSWORD || '').length < 16) missing.push('EDITOR_PASSWORD (at least 16 characters)');
  if (!site.baseUrl) missing.push('baseUrl in config/site.json');
  else if (!/^https:\/\/[^/]+/i.test(site.baseUrl)) missing.push('baseUrl in config/site.json (must use HTTPS)');
  if (process.env.S3_ENDPOINT && !/^https:\/\//i.test(process.env.S3_ENDPOINT)) missing.push('S3_ENDPOINT (must use HTTPS)');
  if (process.env.DATABASE_SSL !== 'true') missing.push('DATABASE_SSL=true');

  const mode = process.env.PAYSTACK_MODE || 'test';
  const prefix = mode === 'live' ? 'live_' : 'test_';
  if (!['test', 'live'].includes(mode) ||
      !process.env.PAYSTACK_SECRET_KEY?.startsWith(`sk_${prefix}`) ||
      !process.env.PAYSTACK_PUBLIC_KEY?.startsWith(`pk_${prefix}`)) {
    missing.push('matching Paystack keys for PAYSTACK_MODE');
  }
  if (site.policiesRequireApproval) missing.push('approved policies (set policiesRequireApproval=false in config/site.json)');
  if (!site.contactEmail) missing.push('contactEmail in config/site.json');
  if (!site.publisherName) missing.push('publisherName in config/site.json');
  if (!site.publisherCountry) missing.push('publisherCountry in config/site.json');
  if (!site.privacyRetentionSchedule) missing.push('privacyRetentionSchedule in config/site.json');
  if (!site.preservationService) missing.push('preservationService in config/site.json');
  if (!site.waiverCriteria) missing.push('waiverCriteria in config/site.json');
  if (!site.refundTerms) missing.push('refundTerms in config/site.json');
  if (!Number.isFinite(Number(site.fees.nigeriaNgn)) || Number(site.fees.nigeriaNgn) <= 0) {
    missing.push('fees.nigeriaNgn (positive amount in config/site.json)');
  }
  if (site.fees.internationalUsd !== null && site.fees.internationalUsd !== '' &&
      (!Number.isFinite(Number(site.fees.internationalUsd)) || Number(site.fees.internationalUsd) <= 0)) {
    missing.push('fees.internationalUsd (positive amount or null in config/site.json)');
  }
  if (missing.length) {
    throw new Error(`Production configuration is incomplete: ${missing.join(', ')}`);
  }
}

if (process.env.NODE_ENV === 'production') validateProductionConfiguration();
const { default: app } = await import('./app.js');
const { getPool } = await import('./db.js');

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => {
  console.log(`JAID website listening on port ${port}.`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(async () => {
    if (process.env.DATABASE_URL) {
      try {
        await getPool().end();
      } catch (error) {
        console.error('Unable to close the database pool cleanly:', error.message);
        process.exitCode = 1;
      }
    }
    process.exit();
  }));
}
