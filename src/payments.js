import crypto from 'node:crypto';

export function verifyPaystackSignature(body, signature, secret) {
  if (!Buffer.isBuffer(body) || typeof signature !== 'string' || !secret ||
      !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha512', secret).update(body).digest();
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), expected);
}

export function paystackKeysMatch(mode, secretKey, publicKey) {
  const prefix = mode === 'live' ? 'live_' : mode === 'test' ? 'test_' : null;
  return Boolean(prefix && secretKey?.startsWith(`sk_${prefix}`) && publicKey?.startsWith(`pk_${prefix}`));
}

export function toMinorUnits(amount, currency) {
  const numericAmount = Number(amount);
  if (!['NGN', 'USD'].includes(currency) || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error('A positive amount and supported currency are required.');
  }
  const minorAmount = Math.round(numericAmount * 100);
  if (!Number.isSafeInteger(minorAmount)) throw new Error('Payment amount is outside the supported range.');
  return minorAmount;
}
