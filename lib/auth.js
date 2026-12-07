'use strict';
// Proving a wallet is yours without a transaction: the wallet signs a short message and the server checks the signature (ed25519, built into Node).
// A signed message cannot move funds. The server then hands out a short-lived token tied to that wallet and coin.
const crypto = require('crypto');
const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function b58decode(s) {
  let n = 0n; for (const c of String(s)) { const i = ALPHA.indexOf(c); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  const bytes = []; while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of String(s)) { if (c === '1') bytes.unshift(0); else break; }
  return Buffer.from(bytes);
}
function b58encode(buf) {
  let n = 0n; for (const b of buf) n = n * 256n + BigInt(b);
  let s = ''; while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
const SPKI = Buffer.from('302a300506032b6570032100', 'hex'); // wraps a raw 32 byte ed25519 key so Node can read it
function verifySignature(ownerB58, message, sig) {
  try {
    const pub = b58decode(ownerB58); if (pub.length !== 32 || !sig || sig.length !== 64) return false;
    return crypto.verify(null, Buffer.from(message, 'utf8'), crypto.createPublicKey({ key: Buffer.concat([SPKI, pub]), format: 'der', type: 'spki' }), sig);
  } catch (e) { return false; }
}
const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('base64url');
function makeToken({ owner, mint, exp }, secret) { const body = [owner, mint, exp].join('.'); return body + '.' + hmac(secret, body); }
function readToken(token, secret, now) {
  const parts = String(token || '').split('.'); if (parts.length !== 4) return null;
  const [owner, mint, exp, mac] = parts, want = hmac(secret, [owner, mint, exp].join('.'));
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  if (!(+exp > (now || Date.now()))) return null;
  return { owner, mint, exp: +exp };
}
const challengeText = (mint, owner, nonce) => 'Mutant sign-in\nCoin: ' + mint + '\nWallet: ' + owner + '\nNonce: ' + nonce + '\nThis only proves you own this wallet. It cannot move funds.';
module.exports = { b58decode, b58encode, verifySignature, makeToken, readToken, challengeText };
