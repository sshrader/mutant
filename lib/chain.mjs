// Server side of Mutant's chain work: it only READS the chain. It holds no wallet and no keys.
// It remembers which coins were launched (jobs) and runs the crank on each, saving progress for the site.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chainSource } from '../crank/chain-source.mjs';
const require = createRequire(import.meta.url);
const { createCrank, fileStore } = require('../crank/crank.js');
const founder = require('./founder.js');
const E = require('../sim/evolution.js');

const DATA = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const INTERVAL = (+process.env.CRANK_INTERVAL || 15) * 1000;
const NW = require('./network.js');
export const network = NW.network, livePaths = NW.livePaths, defaultPath = NW.defaultPath, rpcUrl = NW.rpcServer;
globalThis.MUTANT_NET = network();
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d', checked = {};
// Refuses to go on if the RPC answers as the other network. Checked once per RPC address.
export async function assertNetwork(conn) {
  const url = rpcUrl(); if (checked[url]) return;
  const isMainRpc = (await conn.getGenesisHash()) === MAINNET_GENESIS;
  if (isMainRpc !== (network() === 'mainnet')) throw new Error('The RPC answers as ' + (isMainRpc ? 'mainnet' : 'devnet') + ' but NETWORK is ' + network() + '. Refusing to continue.');
  checked[url] = true;
}
export const platformId = () => process.env.PLATFORM_ID || null;

const jobsFile = () => path.join(DATA, 'jobs.json');
const readJobs = () => { try { return JSON.parse(fs.readFileSync(jobsFile(), 'utf8')); } catch (e) { return {}; } };
const writeJobs = (j) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(jobsFile(), JSON.stringify(j)); };
const timers = {};
const witnessFile = (id) => path.join(DATA, 'witness', id + '.json');

// Witnesses: whoever holds the coin at the moment it mutates. Reads every token account of the mint, skips program-owned accounts
// (the pool's vault), adds up each wallet, and keeps the biggest 1000. A snapshot is only as honest as one moment, so it is a record, not a reward by itself.
async function snapshot(job, ev) {
  const web3 = await import('@solana/web3.js'), conn = new web3.Connection(rpcUrl(), 'confirmed');
  const accts = await conn.getProgramAccounts(new web3.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'), { filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: job.mint } }] });
  const by = {};
  for (const a of accts) {
    const d = a.account.data, amount = d.readBigUInt64LE(64); if (amount === 0n) continue;
    const ownerBytes = d.subarray(32, 64); if (!web3.PublicKey.isOnCurve(ownerBytes)) continue; // a program account, not a person
    const owner = new web3.PublicKey(ownerBytes).toBase58(); by[owner] = (by[owner] || 0n) + amount;
  }
  const holders = Object.entries(by).sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0)), top = holders.slice(0, 1000).map(([owner, amount]) => ({ owner, amount: amount.toString() }));
  let all = {}; try { all = JSON.parse(fs.readFileSync(witnessFile(job.id), 'utf8')); } catch (e) {}
  all[ev.stage] = { stage: ev.stage, name: ev.name, t: ev.t, count: holders.length, holders: top };
  fs.mkdirSync(path.dirname(witnessFile(job.id)), { recursive: true }); fs.writeFileSync(witnessFile(job.id), JSON.stringify(all));
}

async function startJob(job) {
  if (timers[job.id]) return;
  const pathDef = E.loadPaths().find((p) => p.id === job.pathId);
  const source = await chainSource({ rpcUrl: rpcUrl(), poolAddress: job.pool });
  const crank = createCrank({ id: job.id, pathDef, source, store: fileStore(path.join(DATA, 'progress')), onEvolve: (ev) => snapshot(job, ev) });
  let running = false;
  const go = async () => { if (running) return; running = true; try { await crank.tickAsync(Math.floor(Date.now() / 1000)); } catch (e) { console.error('crank', job.id, e.message); } running = false; };
  go(); timers[job.id] = setInterval(go, INTERVAL);
}
export async function resume() {
  for (const j of Object.values(readJobs())) await startJob(j).catch((e) => console.error('resume', j.id, e.message));
  await reconcileFounder().catch((e) => console.error('founder check:', e.message));
}

// If FOUNDER_WALLET is set and no founder has been picked yet, look through the coins this server already watches, oldest first, and pick the first one
// that wallet launched. It reads each coin's creator from its pool account (and remembers it on the job). This repairs a coin that was registered
// before the variable was set, or whose registration the founder check missed. Runs at startup and on every registration.
export async function reconcileFounder() {
  const w = (process.env.FOUNDER_WALLET || '').trim();
  if (!w || process.env.FOUNDER_MINT || founder.current(DATA)) return null;
  const jobs = readJobs(), list = Object.values(jobs).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (!list.length) return null;
  const web3 = await import('@solana/web3.js'), ray = await import('@raydium-io/raydium-sdk-v2'), conn = new web3.Connection(rpcUrl(), 'confirmed');
  let changed = false, picked = null;
  for (const j of list) {
    if (!j.creator) {
      const info = await conn.getAccountInfo(new web3.PublicKey(j.pool)); if (!info) continue;
      const st = ray.LaunchpadPool.decode(info.data); if (st.creator) { j.creator = st.creator.toBase58(); changed = true; }
    }
    if (j.creator === w) { if (founder.claim(DATA, j.creator, j.mint)) picked = j.mint; break; }
  }
  if (changed) writeJobs(jobs);
  return picked;
}

// The browser launched a coin and tells the server to watch it. The server checks the chain itself and trusts nothing in the request.
export async function register({ mint, pool, name = '', symbol = '', pathId = defaultPath(), metaId = '' }) {
  const chosen = livePaths().find((x) => x.id === String(pathId));
  if (!chosen) throw new Error('Unknown ' + network() + ' evolution path.');
  const web3 = await import('@solana/web3.js'), ray = await import('@raydium-io/raydium-sdk-v2');
  const program = (await import('../src/net.js')).launchProgram(), m = new web3.PublicKey(String(mint)), p = new web3.PublicKey(String(pool));
  const id = m.toBase58().slice(0, 12), jobs = readJobs();
  if (jobs[id]) { const f = await reconcileFounder().catch(() => null); return { job: jobs[id], existed: true, founder: f === jobs[id].mint }; }
  if (Object.keys(jobs).length >= 200) throw new Error('This test server is watching its maximum number of coins.');
  const conn = new web3.Connection(rpcUrl(), 'confirmed'); await assertNetwork(conn); const info = await conn.getAccountInfo(p);
  if (!info || !info.owner.equals(program)) throw new Error('That is not a LaunchLab pool.');
  const st = ray.LaunchpadPool.decode(info.data);
  if (st.mintA.toBase58() !== m.toBase58()) throw new Error('That pool is not for that mint.');
  if (platformId() && st.platformId.toBase58() !== platformId()) throw new Error('That coin was not launched under the Mutant platform.');
  const job = { id, mint: m.toBase58(), pool: p.toBase58(), name: String(name).slice(0, 32), symbol: String(symbol).slice(0, 10), pathId: chosen.id, metaId: /^[a-f0-9]{16}$/.test(String(metaId)) ? String(metaId) : '', createdAt: Date.now() };
  if (st.creator) job.creator = st.creator.toBase58();
  jobs[id] = job; writeJobs(jobs);
  // The first coin made by FOUNDER_WALLET is the founder coin. The creator comes from the chain, not from the request. A missing field must never fail a
  // registration, and the check comes before the tracker starts so that a tracker error cannot skip it.
  const isFounder = founder.claim(DATA, job.creator || null, job.mint);
  await startJob(job);
  return { job, founder: isFounder };
}

// How much of a coin a wallet holds right now, as a raw amount string. Used to gate the holder room.
export async function holdingOf(mint, owner) {
  const web3 = await import('@solana/web3.js'), conn = new web3.Connection(rpcUrl(), 'confirmed');
  const r = await conn.getParsedTokenAccountsByOwner(new web3.PublicKey(owner), { mint: new web3.PublicKey(mint) });
  return r.value.reduce((a, x) => a + BigInt(x.account.data.parsed.info.tokenAmount.amount), 0n).toString();
}

// A confirmed transaction in readable form (for checking drop payments). Null if the network does not know it yet.
export async function getTx(signature) {
  const web3 = await import('@solana/web3.js'), conn = new web3.Connection(rpcUrl(), 'confirmed');
  const tx = await conn.getParsedTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  return tx ? JSON.parse(JSON.stringify(tx)) : null;
}

// The funder's most recent transactions, to find a drop payment that landed but was never recorded. Throws if the network cannot be asked.
export async function recentTxs(address, sinceSeconds) {
  const web3 = await import('@solana/web3.js'), conn = new web3.Connection(rpcUrl(), 'confirmed');
  const sigs = (await conn.getSignaturesForAddress(new web3.PublicKey(address), { limit: 30 })).filter((x) => !x.err && (!x.blockTime || x.blockTime >= sinceSeconds - 120));
  const out = [];
  for (const x of sigs) { const tx = await conn.getParsedTransaction(x.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }); if (tx) out.push({ sig: x.signature, tx: JSON.parse(JSON.stringify(tx)) }); }
  return out;
}
