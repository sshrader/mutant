// Browser-side devnet launch for Mutant, in the style of AnonPay/BurnPad: the browser makes a one-time burner wallet, you fund it,
// and the burner signs the Raydium LaunchLab launch. The server never sees the key. NOT RUN YET (ported from AnonPay's createCoinLaunchLab).
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import BN from 'bn.js';
import { DEV_API_URLS, DEVNET_PROGRAM_ID, LaunchpadPool, Raydium, TxVersion, getPdaLaunchpadConfigId, getPdaLaunchpadPoolId } from '@raydium-io/raydium-sdk-v2';

const NATIVE = new PublicKey('So11111111111111111111111111111111111111112');
const programId = DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM;
let RPC = 'https://api.devnet.solana.com';
export const setRpc = (u) => { if (u) RPC = u; };
const conn = () => new Connection(RPC, 'confirmed');
const n = (b) => Number(b.toString());

export const newBurner = () => Keypair.generate();
export const burnerFromSecret = (arr) => Keypair.fromSecretKey(Uint8Array.from(arr));
export const secretOf = (kp) => Array.from(kp.secretKey);
export const addressOf = (kp) => kp.publicKey.toBase58();
export async function balanceSol(kp) { return (await conn().getBalance(kp.publicKey)) / LAMPORTS_PER_SOL; }
export async function airdrop(kp, sol) { const c = conn(); const sig = await c.requestAirdrop(kp.publicKey, Math.round(sol * LAMPORTS_PER_SOL)); await c.confirmTransaction(sig, 'confirmed'); return sig; }

async function raydiumFor(kp) {
  const r = await Raydium.load({ connection: conn(), owner: kp.publicKey, cluster: 'devnet', disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed',
    urlConfigs: { ...DEV_API_URLS, BASE_HOST: 'https://api-v3-devnet.raydium.io', OWNER_BASE_HOST: 'https://owner-v1-devnet.raydium.io' } });
  r.api.fetchLaunchConfigs = async () => []; // every number is passed in below
  return r;
}
async function sendAll(kp, out, extra, step) {
  const c = conn(), txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
  const sigs = [];
  for (let i = 0; i < txs.length; i++) {
    const tx = txs[i], req = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures);
    tx.sign([kp, ...extra.filter((k) => req.some((r) => r.equals(k.publicKey)))]);
    step && step('Sending transaction ' + (i + 1) + ' of ' + txs.length);
    const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await c.confirmTransaction(sig, 'confirmed'); sigs.push(sig);
  }
  return sigs;
}

// platform: the Mutant LaunchLab platform address (from /api/config). raiseSol is small on purpose so the start cap sits under the first stage.
export async function launchToken({ burner, platform, name, symbol, uri = '', raiseSol = 3, buySol = 0 }, step) {
  const bal = await balanceSol(burner), need = 0.06 + buySol;
  if (bal < need) throw new Error('The burner has ' + bal.toFixed(3) + ' SOL. A ' + buySol + ' SOL first buy plus fees needs about ' + need.toFixed(2) + ' SOL.');
  step && step('Building the launch');
  const mint = Keypair.generate(), r = await raydiumFor(burner);
  const out = await r.launchpad.createLaunchpad({
    programId, platformId: new PublicKey(platform), configId: getPdaLaunchpadConfigId(programId, NATIVE, 0, 0).publicKey, mintA: mint.publicKey, decimals: 6, mintBDecimals: 9,
    name, symbol, uri, migrateType: 'cpmm', txVersion: TxVersion.V0,
    supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raiseSol * 1e9)),
    createOnly: !(buySol > 0), buyAmount: new BN(Math.round(buySol * 1e9)), slippage: new BN(300), extraSigners: [mint]
  });
  const sigs = await sendAll(burner, out, [mint], step);
  const pool = getPdaLaunchpadPoolId(programId, mint.publicKey, NATIVE).publicKey;
  const info = await conn().getAccountInfo(pool); if (!info) throw new Error('Launched, but the pool account was not found yet. Check the explorer.');
  const p = LaunchpadPool.decode(info.data);
  const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
  return { mint: mint.publicKey.toBase58(), pool: pool.toBase58(), sigs, startCapSol: price * (n(p.supply) / 10 ** p.mintDecimalsA), raiseTargetSol: n(p.totalFundRaisingB) / 1e9 };
}
export async function buyMore({ burner, mint, sol }, step) {
  const r = await raydiumFor(burner); await r.account.fetchWalletTokenAccounts().catch(() => null);
  const out = await r.launchpad.buyToken({ programId, mintA: new PublicKey(mint), slippage: new BN(500), txVersion: TxVersion.V0, buyAmount: new BN(Math.round(sol * 1e9)) });
  return sendAll(burner, out, [], step);
}
