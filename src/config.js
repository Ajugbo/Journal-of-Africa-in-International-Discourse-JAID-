import { readFile } from 'node:fs/promises';

const configUrl = new URL('../config/site.json', import.meta.url);

export const site = JSON.parse(await readFile(configUrl, 'utf8'));

export const publicBaseUrl = (site.baseUrl || 'http://localhost:3000')
  .replace(/\/+$/, '');

export function feeForCountry(country) {
  if (country.trim().toLowerCase() === 'nigeria') {
    const amount = Number(site.fees.nigeriaNgn);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('The Nigeria NGN acceptance fee must be a positive number.');
    }
    return { currency: 'NGN', amount };
  }
  if (site.fees.internationalUsd === null || site.fees.internationalUsd === '' || site.fees.internationalUsd === undefined) {
    return { currency: 'USD', amount: null };
  }
  const amount = Number(site.fees.internationalUsd);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('The international USD acceptance fee must be a positive number.');
  }
  return { currency: 'USD', amount };
}

export function feeForCurrency(currency) {
  if (currency === 'NGN') return feeForCountry('Nigeria');
  if (currency === 'USD') return feeForCountry('international');
  throw new Error('Unsupported fee currency.');
}
