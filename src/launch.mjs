// Browser-side devnet launch for Mutant, in the style of AnonPay/BurnPad: you connect a wallet (Phantom etc.) or use a one-time burner,
// and that wallet signs the Raydium LaunchLab launch. The server never sees the key. NOT RUN YET (ported from AnonPay's createCoinLaunchLab).
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import BN from 'bn.js';
import { DEV_API_URLS, DEVNET_PROGRAM_ID, LaunchpadPool, Raydium, TxVersion, getPdaLaunchpadConfigId, getPdaLaunchpadPoolId } from '@raydium-io/raydium-sdk-v2';

const NATIVE = new PublicKey('So11111111111111111111111111111111111111112');
const programId = DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM;
let RPC = 'https://api.devnet.solana.com';
export const setRpc = (u) => { if (u) RPC = u; };
const conn = () => new Connection(RPC, 'confirmed');
const n = (b) => Number(b.toString());

// A signer is { address, wallet } where wallet.signTransaction(tx) works like Phantom's. A burner keypair is wrapped to look the same.
export const newBurner = () => Keypair.generate();
export const signerFromBurner = (kp) => ({ address: kp.publicKey.toBase58(), wallet: { signTransaction: async (tx) => { if (typeof tx.partialSign === 'function') tx.partialSign(kp); else tx.sign([kp]); return tx; } } });
export const signerFromProvider = (provider, address) => ({ address, wallet: provider });
export const burnerFromSecret = (arr) => Keypair.fromSecretKey(Uint8Array.from(arr));
export const secretOf = (kp) => Array.from(kp.secretKey);
export const addressOf = (kp) => kp.publicKey.toBase58();
export async function balanceSol(address) { return (await conn().getBalance(new PublicKey(address))) / LAMPORTS_PER_SOL; }
export async function airdrop(address, sol) { const c = conn(); const sig = await c.requestAirdrop(new PublicKey(address), Math.round(sol * LAMPORTS_PER_SOL)); await c.confirmTransaction(sig, 'confirmed'); return sig; }

async function raydiumFor(signer) {
  const r = await Raydium.load({ connection: conn(), owner: new PublicKey(signer.address), cluster: 'devnet', disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed',
    urlConfigs: { ...DEV_API_URLS, BASE_HOST: 'https://api-v3-devnet.raydium.io', OWNER_BASE_HOST: 'https://owner-v1-devnet.raydium.io' } });
  r.api.fetchLaunchConfigs = async () => []; // every number is passed in below
  return r;
}
// Dry run, then the wallet signs first and the new mint (if any) signs second, so a wallet that adjusts the transaction
// cannot invalidate the mint's signature (same order as AnonPay).
async function sendAll(signer, out, extra, step) {
  const c = conn(), txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
  const sigs = [];
  for (let i = 0; i < txs.length; i++) {
    const tx = txs[i], tag = ' (' + (i + 1) + ' of ' + txs.length + ')';
    step && step('Dry run' + tag);
    const sim = await c.simulateTransaction(tx);
    if (sim.value.err) throw new Error('The network rejected the dry run: ' + JSON.stringify(sim.value.err) + ((sim.value.logs || []).slice(-4).join(' | ') ? '. ' + sim.value.logs.slice(-4).join(' | ') : ''));
    step && step('Approve in your wallet' + tag);
    let signed = await signer.wallet.signTransaction(tx);
    const req = signed.message.staticAccountKeys.slice(0, signed.message.header.numRequiredSignatures);
    for (const k of extra) if (req.some((r) => r.equals(k.publicKey))) { if (typeof signed.partialSign === 'function') signed.partialSign(k); else signed.sign([k]); }
    step && step('Sending' + tag);
    const raw = signed.serialize(), latest = await c.getLatestBlockhash('confirmed');
    let sig = null;
    for (let t = 0; t < 6 && !sig; t++) {
      try { sig = await c.sendRawTransaction(raw, { skipPreflight: t >= 4, preflightCommitment: 'processed' }); }
      catch (e) { if (t === 5 || !/blockhash not found/i.test(String((e && e.message) || e))) throw e; await new Promise((r) => setTimeout(r, 1200)); }
    }
    const res = await c.confirmTransaction({ signature: sig, blockhash: signed.message.recentBlockhash, lastValidBlockHeight: latest.lastValidBlockHeight }, 'confirmed');
    if (res.value.err) throw new Error('Transaction failed: ' + JSON.stringify(res.value.err));
    sigs.push(sig);
  }
  return sigs;
}

// platform: the Mutant LaunchLab platform address (from /api/config). raiseSol is small on purpose so the start cap sits under the first stage.
export async function launchToken({ signer, platform, name, symbol, uri = '', raiseSol = 3, buySol = 0 }, step) {
  const bal = await balanceSol(signer.address), need = 0.06 + buySol;
  if (bal < need) throw new Error('The wallet has ' + bal.toFixed(3) + ' SOL. A ' + buySol + ' SOL first buy plus fees needs about ' + need.toFixed(2) + ' SOL.');
  step && step('Building the launch');
  const mint = Keypair.generate(), r = await raydiumFor(signer);
  const out = await r.launchpad.createLaunchpad({
    programId, platformId: new PublicKey(platform), configId: getPdaLaunchpadConfigId(programId, NATIVE, 0, 0).publicKey, mintA: mint.publicKey, decimals: 6, mintBDecimals: 9,
    name, symbol, uri, migrateType: 'cpmm', txVersion: TxVersion.V0,
    supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raiseSol * 1e9)),
    createOnly: !(buySol > 0), buyAmount: new BN(Math.round(buySol * 1e9)), slippage: new BN(300), extraSigners: [mint]
  });
  const sigs = await sendAll(signer, out, [mint], step);
  const pool = getPdaLaunchpadPoolId(programId, mint.publicKey, NATIVE).publicKey;
  const info = await conn().getAccountInfo(pool); if (!info) throw new Error('Launched, but the pool account was not found yet. Check the explorer.');
  const p = LaunchpadPool.decode(info.data);
  const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
  return { mint: mint.publicKey.toBase58(), pool: pool.toBase58(), sigs, startCapSol: price * (n(p.supply) / 10 ** p.mintDecimalsA), raiseTargetSol: n(p.totalFundRaisingB) / 1e9 };
}
export async function buyMore({ signer, mint, sol }, step) {
  const r = await raydiumFor(signer); await r.account.fetchWalletTokenAccounts().catch(() => null);
  const out = await r.launchpad.buyToken({ programId, mintA: new PublicKey(mint), slippage: new BN(500), txVersion: TxVersion.V0, buyAmount: new BN(Math.round(sol * 1e9)) });
  return sendAll(signer, out, [], step);
}
