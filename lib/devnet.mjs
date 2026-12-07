// Devnet test harness used by the server (test page) and by scripts/. NOT RUN YET: written without network or the Raydium SDK.
// The server keeps its own throwaway DEVNET wallet (DATA_DIR/devnet-key.json, or DEVNET_KEYPAIR as a JSON array). Never put real funds in it.
// Ported from AnonPay's src/launch.mjs (createCoinLaunchLab, buy) and scripts/launchlab-platform.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chainSource } from '../crank/chain-source.mjs';
const require = createRequire(import.meta.url);
const { createCrank, fileStore } = require('../crank/crank.js');
const E = require('../sim/evolution.js');

const DATA = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const NATIVE = 'So11111111111111111111111111111111111111112';
const INTERVAL = (+process.env.CRANK_INTERVAL || 15) * 1000;
const RPC = () => process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';

let sdk, cache = {};
async function load() {
  if (!sdk) {
    try { sdk = { web3: await import('@solana/web3.js'), BN: (await import('bn.js')).default, ray: await import('@raydium-io/raydium-sdk-v2') }; }
    catch (e) { throw new Error('SDK not installed (' + e.message + '). Run npm install.'); }
  }
  return sdk;
}
async function ctx() {
  if (cache.ctx) return cache.ctx;
  const { web3, ray } = await load();
  fs.mkdirSync(DATA, { recursive: true });
  let secret;
  if (process.env.DEVNET_KEYPAIR) secret = JSON.parse(process.env.DEVNET_KEYPAIR);
  else if (process.env.KEYPAIR) secret = JSON.parse(fs.readFileSync(process.env.KEYPAIR, 'utf8'));
  else {
    const f = path.join(DATA, 'devnet-key.json');
    if (fs.existsSync(f)) secret = JSON.parse(fs.readFileSync(f, 'utf8'));
    else { secret = Array.from(web3.Keypair.generate().secretKey); fs.writeFileSync(f, JSON.stringify(secret), { mode: 0o600 }); }
  }
  const payer = web3.Keypair.fromSecretKey(Uint8Array.from(secret));
  const conn = new web3.Connection(RPC(), 'confirmed');
  if ((await conn.getGenesisHash()) === MAINNET_GENESIS) throw new Error('This harness is devnet only.');
  const programId = ray.DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM;
  const platformId = ray.getPdaPlatformId(programId, payer.publicKey).publicKey;
  return (cache.ctx = { web3, ray, BN: sdk.BN, payer, conn, programId, platformId, persistent: !!process.env.DATA_DIR || !!process.env.DEVNET_KEYPAIR });
}
async function raydium() {
  if (cache.raydium) return cache.raydium;
  const { ray, payer, conn } = await ctx();
  const r = await ray.Raydium.load({ connection: conn, owner: payer, cluster: 'devnet', disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed',
    urlConfigs: { ...ray.DEV_API_URLS, BASE_HOST: 'https://api-v3-devnet.raydium.io', OWNER_BASE_HOST: 'https://owner-v1-devnet.raydium.io' } });
  r.api.fetchLaunchConfigs = async () => []; // we pass every number ourselves
  return (cache.raydium = r);
}
async function sendAll(out, extraSigners, log) {
  const { payer, conn } = await ctx();
  const txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
  const sigs = [];
  for (const tx of txs) {
    const req = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures);
    tx.sign([payer, ...extraSigners.filter((k) => req.some((r) => r.equals(k.publicKey)))]);
    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await conn.confirmTransaction(sig, 'confirmed'); sigs.push(sig); if (log) log('sent ' + sig);
  }
  return sigs;
}

// ---- jobs: launched tokens the crank is watching ----
const jobsFile = () => path.join(DATA, 'jobs.json');
const readJobs = () => { try { return JSON.parse(fs.readFileSync(jobsFile(), 'utf8')); } catch (e) { return {}; } };
const writeJobs = (j) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(jobsFile(), JSON.stringify(j)); };
const timers = {};
async function startJob(job) {
  if (timers[job.id]) return;
  const pathDef = E.loadPaths().find((p) => p.id === job.pathId);
  const source = await chainSource({ rpcUrl: RPC(), poolAddress: job.pool });
  const crank = createCrank({ id: job.id, pathDef, source, store: fileStore(path.join(DATA, 'progress')) });
  const go = () => { try { crank.tick(Math.floor(Date.now() / 1000)); } catch (e) { console.error('crank', job.id, e.message); } };
  go(); timers[job.id] = setInterval(go, INTERVAL);
}
export async function resume() { for (const j of Object.values(readJobs())) await startJob(j).catch((e) => console.error('resume', j.id, e.message)); }

// ---- actions ----
export async function status() {
  const { payer, conn, platformId, persistent } = await ctx();
  return { address: payer.publicKey.toBase58(), balanceSol: (await conn.getBalance(payer.publicKey)) / 1e9, platform: platformId.toBase58(), platformExists: !!(await conn.getAccountInfo(platformId)), keyPersistent: persistent, jobs: Object.values(readJobs()), rpc: RPC() };
}
export async function airdrop(sol = 1) {
  const { payer, conn } = await ctx();
  const sig = await conn.requestAirdrop(payer.publicKey, Math.round(Math.min(2, sol) * 1e9)); await conn.confirmTransaction(sig, 'confirmed'); return { sig };
}
export async function createPlatform() {
  const { web3, ray, BN, payer, conn, programId, platformId } = await ctx();
  if (await conn.getAccountInfo(platformId)) return { platform: platformId.toBase58(), existed: true };
  const list = (await (await fetch('https://api-v3-devnet.raydium.io/main/cpmm-config')).json()).data || [];
  const pick = list.find((c) => c.index === 0) || list[0];
  if (!pick) throw new Error('Could not read Raydium CPMM configs.');
  const r = await raydium(), web = process.env.PUBLIC_URL || 'https://mutant.example';
  // Rates are out of 1,000,000: 0.25% platform fee, 0.5% creator fee; all graduation LP burned.
  const { execute, extInfo } = await r.launchpad.createPlatformConfig({
    programId, platformAdmin: payer.publicKey, platformClaimFeeWallet: payer.publicKey, platformLockNftWallet: payer.publicKey, platformVestingWallet: web3.PublicKey.default,
    cpConfigId: new web3.PublicKey(pick.id), transferFeeExtensionAuth: payer.publicKey, creatorFeeRate: new BN(5000), feeRate: new BN(2500),
    migrateCpLockNftScale: { platformScale: new BN(0), creatorScale: new BN(0), burnScale: new BN(1000000) },
    name: 'Mutant', web, img: web + '/favicon.svg', txVersion: ray.TxVersion.V0 });
  const sent = await execute({ sendAndConfirm: true });
  return { platform: extInfo.platformId.toBase58(), tx: sent.txId || null };
}
export async function launch({ name, symbol, raise = 3, buy = 0, uri = '' }, log) {
  if (!name || !symbol) throw new Error('name and symbol are required');
  const { web3, ray, BN, payer, conn, programId, platformId } = await ctx();
  if (!(await conn.getAccountInfo(platformId))) throw new Error('Create the platform first.');
  const bal = (await conn.getBalance(payer.publicKey)) / 1e9;
  if (bal < 0.06 + buy) throw new Error(`Balance is ${bal.toFixed(3)} SOL; need about ${(0.06 + buy).toFixed(2)}. Use the airdrop button or https://faucet.solana.com.`);
  const mint = web3.Keypair.generate(), native = new web3.PublicKey(NATIVE), r = await raydium();
  const out = await r.launchpad.createLaunchpad({
    programId, platformId, configId: ray.getPdaLaunchpadConfigId(programId, native, 0, 0).publicKey, mintA: mint.publicKey, decimals: 6, mintBDecimals: 9,
    name, symbol, uri, migrateType: 'cpmm', txVersion: ray.TxVersion.V0,
    supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raise * 1e9)),
    createOnly: !(buy > 0), buyAmount: new BN(Math.round(buy * 1e9)), slippage: new BN(300), extraSigners: [mint] });
  await sendAll(out, [mint], log);
  const pool = ray.getPdaLaunchpadPoolId(programId, mint.publicKey, native).publicKey;
  const p = ray.LaunchpadPool.decode((await conn.getAccountInfo(pool)).data), n = (b) => Number(b.toString());
  const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
  const startCap = price * (n(p.supply) / 10 ** p.mintDecimalsA), threshold = E.loadPaths().find((x) => x.id === 'devnet-test').stages[1].threshold;
  const job = { id: mint.publicKey.toBase58().slice(0, 12), mint: mint.publicKey.toBase58(), pool: pool.toBase58(), name, symbol, pathId: 'devnet-test', createdAt: Date.now() };
  const jobs = readJobs(); jobs[job.id] = job; writeJobs(jobs); await startJob(job);
  return { job, startCapSol: startCap, raiseTargetSol: n(p.totalFundRaisingB) / 1e9, warning: startCap >= threshold ? `Start cap is at or above the first threshold (${threshold} SOL). Launch again with a smaller raise.` : null };
}
export async function buy({ id, sol }, log) {
  const job = readJobs()[id]; if (!job) throw new Error('unknown job');
  if (!(sol > 0 && sol <= 5)) throw new Error('sol must be between 0 and 5');
  const { web3, ray, BN, programId } = await ctx(), r = await raydium();
  await r.account.fetchWalletTokenAccounts().catch(() => null);
  const out = await r.launchpad.buyToken({ programId, mintA: new web3.PublicKey(job.mint), slippage: new BN(500), txVersion: ray.TxVersion.V0, buyAmount: new BN(Math.round(sol * 1e9)) });
  return { sigs: await sendAll(out, [], log) };
}

// ---- public: tell the server to watch a coin that a browser burner launched ----
export async function platformAddress() { return process.env.MUTANT_PLATFORM || (await ctx()).platformId.toBase58(); }
export async function register({ mint, pool, name = '', symbol = '' }) {
  const { web3, ray, conn, programId } = await ctx();
  const m = new web3.PublicKey(String(mint)), p = new web3.PublicKey(String(pool));
  const id = m.toBase58().slice(0, 12), jobs = readJobs();
  if (jobs[id]) return { job: jobs[id], existed: true };
  if (Object.keys(jobs).length >= 25) throw new Error('The test server is watching its maximum number of coins.');
  const info = await conn.getAccountInfo(p);
  if (!info || !info.owner.equals(programId)) throw new Error('That is not a LaunchLab pool.');
  const st = ray.LaunchpadPool.decode(info.data);
  if (st.mintA.toBase58() !== m.toBase58()) throw new Error('That pool is not for that mint.');
  { const want = await platformAddress(); if (st.platformId.toBase58() !== want) throw new Error('That coin was not launched under the Mutant platform.'); }
  const job = { id, mint: m.toBase58(), pool: p.toBase58(), name: String(name).slice(0, 32), symbol: String(symbol).slice(0, 10), pathId: 'devnet-test', createdAt: Date.now() };
  jobs[id] = job; writeJobs(jobs); await startJob(job); return { job };
}
