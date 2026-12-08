'use strict';
// The founder coin: the first coin launched by FOUNDER_WALLET that this server registers after the variable is set.
// FOUNDER_MINT, when set, always wins. The pick is written to DATA_DIR/founder.json so it stays fixed across restarts.
const fs = require('fs'), path = require('path');
const file = (dir) => path.join(dir, 'founder.json');
const read = (dir) => { try { return JSON.parse(fs.readFileSync(file(dir), 'utf8')); } catch (e) { return null; } };

let cache = { at: 0, dir: null, wallet: null, mint: null };
// The founder's mint, or null. Cached for a few seconds because pages ask for it on every request.
function current(dir, env) {
  env = env || process.env;
  if (env.FOUNDER_MINT) return env.FOUNDER_MINT;
  const w = (env.FOUNDER_WALLET || '').trim(); if (!w) return null;
  const now = Date.now(); if (cache.dir === dir && cache.wallet === w && now - cache.at < 3000) return cache.mint;
  const r = read(dir), mint = r && r.wallet === w ? r.mint : null;
  cache = { at: now, dir, wallet: w, mint }; return mint;
}
// Called when a coin is registered, with the creator read from the coin's pool account on chain. True if this coin became the founder.
function claim(dir, creator, mint, env) {
  env = env || process.env;
  const w = (env.FOUNDER_WALLET || '').trim(); if (!w || env.FOUNDER_MINT || creator !== w) return false;
  const r = read(dir); if (r && r.wallet === w) return false; // already chosen for this wallet
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(dir), JSON.stringify({ wallet: w, mint, at: Date.now() }));
  cache = { at: 0, dir: null, wallet: null, mint: null }; return true;
}
module.exports = { current, claim };
