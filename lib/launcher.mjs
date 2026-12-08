// The launch API's chain work: builds one LaunchLab launch (and an optional first buy) on the server.
// Two modes:
//   unsigned  The caller names a creator wallet. The server builds the transactions, signs them with the new coin's own key
//             and hands them back. The creator signs and sends them; the server never sees that wallet's key.
//   signed    No creator named. The server signs with LAUNCHER_KEY (a hot wallet kept in an env var), sends, and starts tracking.
// Every transaction goes through the same guard the launch page uses: it may create this one coin and spend at most the first buy.
import { createRequire } from 'node:module';
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import { Raydium, TxVersion, getPdaLaunchpadConfigId, getPdaLaunchpadPoolId } from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';
import { checkLaunchTx } from '../src/guard.js';
import { vaultPair, withUpgradedVaults } from '../src/vaults.js';
import { rpcUrl, platformId, register, assertNetwork } from './chain.mjs';
import { launchProgram, rayOpts } from '../src/net.js';
const require = createRequire(import.meta.url);
const { b58decode } = require('./auth.js');

// The same test curve as the launch page (src/launch.js): 793.1M of 1B sold, a small raise.
const curve = (raiseSol) => ({ supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raiseSol * 1e9)) });
const COST = 0.04;

// LAUNCHER_KEY is either a base58 secret key or the JSON array that `solana-keygen` writes.
export function launcherKey() {
  const raw = String(process.env.LAUNCHER_KEY || '').trim(); if (!raw) return null;
  try { return Keypair.fromSecretKey(Uint8Array.from(raw.startsWith('[') ? JSON.parse(raw) : b58decode(raw))); }
  catch (e) { throw new Error('LAUNCHER_KEY is not a valid secret key.'); }
}

async function build({ conn, user, name, symbol, uri, raiseSol, buySol }) {
  await assertNetwork(conn);
  const program = launchProgram(), platform = platformId();
  if (!platform) throw new Error('PLATFORM_ID is not set on this server.');
  const platformKey = new PublicKey(platform), [plat, bal] = await Promise.all([conn.getAccountInfo(platformKey), conn.getBalance(user)]);
  if (!plat || !plat.owner.equals(program)) throw new Error('The platform account was not found on this network. Check PLATFORM_ID and NETWORK.');
  const need = buySol * 1.03 + COST;
  if (bal / LAMPORTS_PER_SOL < need) throw new Error('The creator wallet has ' + (bal / LAMPORTS_PER_SOL).toFixed(3) + ' SOL and this launch needs about ' + need.toFixed(3) + ' SOL.');
  const raydium = await Raydium.load({ connection: conn, owner: user, ...rayOpts(), disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed' });
  raydium.api.fetchLaunchConfigs = async () => [];
  const mint = Keypair.generate(), lamports = new BN(Math.round(buySol * LAMPORTS_PER_SOL));
  const out = await raydium.launchpad.createLaunchpad({
    programId: program, platformId: platformKey, configId: getPdaLaunchpadConfigId(program, NATIVE_MINT, 0, 0).publicKey, mintA: mint.publicKey, decimals: 6, mintBDecimals: 9,
    name, symbol, uri, migrateType: 'cpmm', txVersion: TxVersion.V0, ...curve(raiseSol),
    slippage: new BN(300), buyAmount: lamports, createOnly: lamports.isZero(), extraSigners: [mint]
  });
  let txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
  const guard = { user, mint: mint.publicKey, program, platform: platformKey, lamports };
  for (let i = 0; i < txs.length; i++) await checkLaunchTx(conn, txs[i], { ...guard, first: i === 0 });
  // A dry run first. Newer devnet programs want the newer fee vault addresses (error 6002 on a buy), which the helper swaps in.
  const sim = (tx) => conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  let r = await sim(txs[0]);
  if (r.value.err && /"Custom":6002/.test(JSON.stringify(r.value.err))) {
    const pairs = [vaultPair.platform(program, platformKey, NATIVE_MINT), vaultPair.creator(program, user, NATIVE_MINT)], next = [];
    for (let i = 0; i < txs.length; i++) { const t = await withUpgradedVaults(conn, txs[i], program, pairs); await checkLaunchTx(conn, t, { ...guard, first: i === 0 }); next.push(t); }
    txs = next; r = await sim(txs[0]);
  }
  if (r.value.err) throw new Error('The network rejected the launch in a dry run: ' + JSON.stringify(r.value.err) + '. ' + (r.value.logs || []).slice(-4).join(' | '));
  // The coin's own key signs now, so the creator only has to add theirs. The blockhash must not be changed after this.
  for (const t of txs) t.sign([mint]);
  const pool = getPdaLaunchpadPoolId(program, mint.publicKey, NATIVE_MINT).publicKey;
  return { txs, mint, pool };
}

// opts: { creator?, name, symbol, uri, raiseSol, buySol, pathId, metaId }. Returns what the API sends back.
export async function run(opts) {
  const conn = new Connection(rpcUrl(), 'confirmed'), kp = opts.creator ? null : launcherKey();
  if (!opts.creator && !kp) throw new Error('Name a creator wallet, or set LAUNCHER_KEY on the server so it can launch for itself.');
  const user = kp ? kp.publicKey : new PublicKey(opts.creator);
  const { txs, mint, pool } = await build({ conn, user, name: opts.name, symbol: opts.symbol, uri: opts.uri, raiseSol: opts.raiseSol, buySol: opts.buySol });
  const base = { mint: mint.publicKey.toBase58(), pool: pool.toBase58() };
  if (!kp) {
    const latest = await conn.getLatestBlockhash('confirmed');
    return { mode: 'unsigned', ...base, creator: user.toBase58(), transactions: txs.map((t) => Buffer.from(t.serialize()).toString('base64')), format: 'base64 versioned transactions, in order', blockhash: txs[0].message.recentBlockhash, lastValidBlockHeight: latest.lastValidBlockHeight, note: 'Sign each transaction with the creator wallet WITHOUT changing the blockhash (the coin key has already signed), send them in order, then POST /api/register with the mint, pool, name, symbol and metaId.' };
  }
  const sigs = [];
  for (const t of txs) {
    t.sign([kp]);
    const sig = await conn.sendRawTransaction(t.serialize(), { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 });
    const latest = await conn.getLatestBlockhash('confirmed');
    const c = await conn.confirmTransaction({ signature: sig, blockhash: t.message.recentBlockhash, lastValidBlockHeight: latest.lastValidBlockHeight }, 'confirmed');
    if (c.value.err) throw new Error('A launch transaction failed on chain: ' + JSON.stringify(c.value.err) + ' (' + sig + ')');
    sigs.push(sig);
  }
  let registered = true, registerError = null;
  try { await register({ mint: base.mint, pool: base.pool, name: opts.name, symbol: opts.symbol, pathId: opts.pathId, metaId: opts.metaId }); } catch (e) { registered = false; registerError = String(e.message || e); }
  return { mode: 'signed', ...base, creator: user.toBase58(), signatures: sigs, registered, registerError };
}
