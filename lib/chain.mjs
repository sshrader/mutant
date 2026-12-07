// Server side of Mutant's chain work: it only READS the chain. It holds no wallet and no keys.
// It remembers which coins were launched (jobs) and runs the crank on each, saving progress for the site.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chainSource } from '../crank/chain-source.mjs';
const require = createRequire(import.meta.url);
const { createCrank, fileStore } = require('../crank/crank.js');
const E = require('../sim/evolution.js');

const DATA = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const INTERVAL = (+process.env.CRANK_INTERVAL || 15) * 1000;
export const rpcUrl = () => process.env.DEVNET_RPC_URL || 'https://api.devnet.solana.com';
export const platformId = () => process.env.PLATFORM_ID || null;

const jobsFile = () => path.join(DATA, 'jobs.json');
const readJobs = () => { try { return JSON.parse(fs.readFileSync(jobsFile(), 'utf8')); } catch (e) { return {}; } };
const writeJobs = (j) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(jobsFile(), JSON.stringify(j)); };
const timers = {};

async function startJob(job) {
  if (timers[job.id]) return;
  const pathDef = E.loadPaths().find((p) => p.id === job.pathId);
  const source = await chainSource({ rpcUrl: rpcUrl(), poolAddress: job.pool });
  const crank = createCrank({ id: job.id, pathDef, source, store: fileStore(path.join(DATA, 'progress')) });
  let running = false;
  const go = async () => { if (running) return; running = true; try { await crank.tickAsync(Math.floor(Date.now() / 1000)); } catch (e) { console.error('crank', job.id, e.message); } running = false; };
  go(); timers[job.id] = setInterval(go, INTERVAL);
}
export async function resume() { for (const j of Object.values(readJobs())) await startJob(j).catch((e) => console.error('resume', j.id, e.message)); }

// The browser launched a coin and tells the server to watch it. The server checks the chain itself and trusts nothing in the request.
export async function register({ mint, pool, name = '', symbol = '', pathId = 'devnet-fast', metaId = '' }) {
  const chosen = E.loadPaths().find((x) => x.id === String(pathId) && x.network === 'devnet');
  if (!chosen) throw new Error('Unknown devnet evolution path.');
  const web3 = await import('@solana/web3.js'), ray = await import('@raydium-io/raydium-sdk-v2');
  const program = ray.DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM, m = new web3.PublicKey(String(mint)), p = new web3.PublicKey(String(pool));
  const id = m.toBase58().slice(0, 12), jobs = readJobs();
  if (jobs[id]) return { job: jobs[id], existed: true };
  if (Object.keys(jobs).length >= 200) throw new Error('This test server is watching its maximum number of coins.');
  const conn = new web3.Connection(rpcUrl(), 'confirmed'), info = await conn.getAccountInfo(p);
  if (!info || !info.owner.equals(program)) throw new Error('That is not a LaunchLab pool.');
  const st = ray.LaunchpadPool.decode(info.data);
  if (st.mintA.toBase58() !== m.toBase58()) throw new Error('That pool is not for that mint.');
  if (platformId() && st.platformId.toBase58() !== platformId()) throw new Error('That coin was not launched under the Mutant platform.');
  const job = { id, mint: m.toBase58(), pool: p.toBase58(), name: String(name).slice(0, 32), symbol: String(symbol).slice(0, 10), pathId: chosen.id, metaId: /^[a-f0-9]{16}$/.test(String(metaId)) ? String(metaId) : '', createdAt: Date.now() };
  jobs[id] = job; writeJobs(jobs); await startJob(job); return { job };
}
