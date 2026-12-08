// Browser side of Mutant: one launch from the connected wallet on Raydium LaunchLab (devnet or mainnet, see net.js). Modelled on SpamPad's src/launch.js
// and AnonPay's createCoinLaunchLab. NOT RUN YET. Bundled to public/launch.js by build.mjs as window.MutantLaunch.
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL, SystemProgram, Transaction } from '@solana/web3.js';
import { NATIVE_MINT, createCloseAccountInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { Raydium, TxVersion, LaunchpadPool, getPdaLaunchpadConfigId, getPdaLaunchpadPoolId, getPdaPlatformId } from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';
import { checkLaunchTx, checkClaimTx } from './guard.js';
import { vaultPair, withUpgradedVaults } from './vaults.js';
import { PUBLIC_DEVNET, signInTime, explorerTx, message, open, phase, sendAndPoll, signAndSend, config } from './common.js';
import { net, isMain, launchProgram, rayOpts } from './net.js';

export const programId = () => launchProgram().toBase58();
const COST = 0.04; // rough rent and network fees for one launch, in SOL
const n = (b) => Number(b.toString());

export async function balanceSol(address) { const { conn } = await open(net()); return (await conn.getBalance(new PublicKey(address))) / LAMPORTS_PER_SOL; }
export async function airdrop(address, sol) {
  if (isMain()) throw new Error('There is no airdrop on mainnet.');
  const conn = new Connection(PUBLIC_DEVNET, 'confirmed'); // the faucet lives on the public server
  const latest = await conn.getLatestBlockhash('confirmed');
  const sig = await conn.requestAirdrop(new PublicKey(address), (sol || 1) * LAMPORTS_PER_SOL);
  await conn.confirmTransaction({ signature: sig, ...latest }, 'confirmed');
  return sig;
}
function loadRaydium(cfg, conn, owner) {
  return Raydium.load({ connection: conn, owner, ...rayOpts(), disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed' });
}

// Wallet approval for a list of transactions: all at once when the wallet can, else one by one. A fresh blockhash is set just before asking.
async function approve(conn, wallet, txs, note) {
  const approved = await signInTime(conn, async (blockhash) => {
    for (const t of txs) { t.message.recentBlockhash = blockhash; t.signatures = t.signatures.map(() => new Uint8Array(64)); }
    if (typeof wallet.signAllTransactions === 'function') return wallet.signAllTransactions(txs);
    const out = []; for (const t of txs) out.push(await wallet.signTransaction(t)); return out;
  }, note);
  return approved;
}

// The market-cap numbers of the test curve: the same shape as pump.fun (793.1M of 1B sold) with a small raise, so the coin starts under the first stage.
const curve = (raiseSol) => ({ supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raiseSol * 1e9)) });

async function sendBuilt(conn, wallet, built, guardOpts, step, label) {
  await phase(step, 'Dry run', async (done) => {
    const simulate = (tx) => conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
    const { program, platform, user } = guardOpts, pairs = [vaultPair.platform(program, platform, NATIVE_MINT), vaultPair.creator(program, user, NATIVE_MINT)];
    let sim = await simulate(built.txs[0]);
    // InvalidInput (6002) on a buy or sell: this program version wants the newer fee vault addresses.
    // A claim that fails with 2505 (the vault it was pointed at holds nothing) is tried once more with the newer vault addresses too: the fees may be in the new vault.
    const errText = JSON.stringify(sim.value.err || ''), vaultErr = (/"Custom":6002/.test(errText) && (sim.value.logs || []).some((l) => /(buy|sell)_exact_in|claim_\w*fee|Claim\w*Fee/i.test(l))) || (guardOpts.claim && /"Custom":2505/.test(errText));
    if (sim.value.err && vaultErr) {
      const txs = [];
      for (let i = 0; i < built.txs.length; i++) { const tx = await withUpgradedVaults(conn, built.txs[i], program, pairs); if (guardOpts.claim) await checkClaimTx(conn, tx, { user, program }); else await checkLaunchTx(conn, tx, { ...guardOpts, first: i === 0 && guardOpts.first }); txs.push(tx); }
      built.txs = txs; sim = await simulate(built.txs[0]);
    }
    if (sim.value.err) throw new Error('The network rejected it: ' + JSON.stringify(sim.value.err) + '. ' + (sim.value.logs || []).slice(-4).join(' | '));
    done('ok', 'The network accepts it');
  });
  let latest, signed;
  await phase(step, 'Approve in your wallet', async (done) => {
    const a = await approve(conn, wallet, built.txs, (t) => done('run', t)); latest = a.latest; signed = a.signed;
    if (built.mint) for (const t of signed) { const req = t.message.staticAccountKeys.slice(0, t.message.header.numRequiredSignatures); if (req.some((k) => k.equals(built.mint.publicKey))) t.sign([built.mint]); }
    done('ok', signed.length + ' transaction' + (signed.length === 1 ? '' : 's') + ' approved');
  });
  const sigs = [];
  for (let i = 0; i < signed.length; i++) {
    const sig = await phase(step, label + (signed.length > 1 ? ' (' + (i + 1) + ' of ' + signed.length + ')' : ''), async (done) => { const s = await sendAndPoll(conn, signed[i].serialize(), latest.lastValidBlockHeight); done('ok', 'Confirmed', explorerTx(config(net()), s)); return s; });
    sigs.push(sig);
  }
  return sigs;
}

// wallet: the connected wallet (Phantom etc.). platform: the PLATFORM_ID address.
export async function launchToken({ wallet, user, platform, name, symbol, uri = '', raiseSol = 3, buySol = 0 }, step) {
  const userKey = new PublicKey(user), program = launchProgram(), platformKey = new PublicKey(platform);
  const { conn } = await phase(step, 'Network and wallet check', async (done) => {
    const o = await open(net()), [plat, bal] = await Promise.all([o.conn.getAccountInfo(platformKey), o.conn.getBalance(userKey)]);
    if (!plat || !plat.owner.equals(program)) throw new Error('The platform account was not found on ' + net() + '. Check PLATFORM_ID.');
    const need = buySol * 1.03 + COST;
    if (bal / LAMPORTS_PER_SOL < need) throw new Error('This wallet has ' + (bal / LAMPORTS_PER_SOL).toFixed(3) + ' SOL and the launch needs about ' + need.toFixed(3) + ' SOL. '+(isMain()?'Add SOL to this wallet.':'Use the airdrop button or faucet.solana.com.')+'');
    done('ok', (isMain() ? 'Mainnet, ' : 'Devnet, ') + (bal / LAMPORTS_PER_SOL).toFixed(3) + ' SOL available');
    return o;
  });
  const raydium = await loadRaydium({}, conn, userKey);
  raydium.api.fetchLaunchConfigs = async () => []; // every curve number is passed in below
  const mint = Keypair.generate(), lamports = new BN(Math.round(buySol * LAMPORTS_PER_SOL));
  const built = await phase(step, 'Build $' + symbol, async (done) => {
    const out = await raydium.launchpad.createLaunchpad({
      programId: program, platformId: platformKey, configId: getPdaLaunchpadConfigId(program, NATIVE_MINT, 0, 0).publicKey, mintA: mint.publicKey, decimals: 6, mintBDecimals: 9,
      name, symbol, uri, migrateType: 'cpmm', txVersion: TxVersion.V0, ...curve(raiseSol),
      slippage: new BN(300), buyAmount: lamports, createOnly: lamports.isZero(), extraSigners: [mint]
    });
    const txs = out.transactions || (out.transaction ? [out.transaction] : []);
    if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
    for (let i = 0; i < txs.length; i++) await checkLaunchTx(conn, txs[i], { user: userKey, mint: mint.publicKey, program, platform: platformKey, lamports, first: i === 0 });
    done('ok', (txs.length === 1 ? 'one transaction' : txs.length + ' transactions: the first buy is NOT in the same transaction as the launch') + ', checked');
    return { txs, mint };
  });
  const sigs = await sendBuilt(conn, wallet, built, { user: userKey, mint: mint.publicKey, program, platform: platformKey, lamports, first: true }, step, 'Launch');
  const pool = getPdaLaunchpadPoolId(program, mint.publicKey, NATIVE_MINT).publicKey;
  const info = await conn.getAccountInfo(pool); if (!info) throw new Error('Launched, but the pool account was not found yet. Check the explorer.');
  const p = LaunchpadPool.decode(info.data);
  const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
  return { mint: mint.publicKey.toBase58(), pool: pool.toBase58(), sigs, startCapSol: price * (n(p.supply) / 10 ** p.mintDecimalsA), raiseTargetSol: n(p.totalFundRaisingB) / 1e9 };
}

export async function buyMore({ wallet, user, platform, mint, sol }, step) {
  const userKey = new PublicKey(user), program = launchProgram(), platformKey = new PublicKey(platform), mintKey = new PublicKey(mint);
  const { conn } = await open(net()), raydium = await loadRaydium({}, conn, userKey), lamports = new BN(Math.round(sol * LAMPORTS_PER_SOL));
  await raydium.account.fetchWalletTokenAccounts().catch(() => null);
  const out = await raydium.launchpad.buyToken({ programId: program, mintA: mintKey, slippage: new BN(500), txVersion: TxVersion.V0, buyAmount: lamports });
  const txs = out.transactions || (out.transaction ? [out.transaction] : []);
  for (const tx of txs) await checkLaunchTx(conn, tx, { user: userKey, mint: mintKey, program, platform: platformKey, lamports, first: false });
  return sendBuilt(conn, wallet, { txs }, { user: userKey, mint: mintKey, program, platform: platformKey, lamports, first: false }, step, 'Buy');
}

// Sells a share of the connected wallet's tokens of this coin back to the curve. Only works before the coin graduates.
export async function sellMore({ wallet, user, platform, mint, percent }, step) {
  if (!(percent > 0 && percent <= 100)) throw new Error('Pick a share to sell between 1 and 100%.');
  const userKey = new PublicKey(user), program = launchProgram(), platformKey = new PublicKey(platform), mintKey = new PublicKey(mint);
  const { conn } = await open(net());
  const accts = await conn.getParsedTokenAccountsByOwner(userKey, { mint: mintKey });
  const total = accts.value.reduce((a, x) => a + BigInt(x.account.data.parsed.info.tokenAmount.amount), 0n);
  if (total === 0n) throw new Error('This wallet holds none of this coin.');
  const amount = percent >= 100 ? total : (total * BigInt(Math.round(percent * 100))) / 10000n;
  if (amount === 0n) throw new Error('That share rounds to zero tokens.');
  const raydium = await loadRaydium({}, conn, userKey);
  await raydium.account.fetchWalletTokenAccounts().catch(() => null);
  const out = await raydium.launchpad.sellToken({ programId: program, mintA: mintKey, sellAmount: new BN(amount.toString()), slippage: new BN(500), txVersion: TxVersion.V0 });
  const txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
  const g = { user: userKey, mint: mintKey, program, platform: platformKey, lamports: new BN(0), first: false };
  for (const tx of txs) await checkLaunchTx(conn, tx, g);
  return sendBuilt(conn, wallet, { txs }, g, step, 'Sell');
}

// One-time setup by the site owner: creates Mutant's own LaunchLab platform account, so the platform fee goes to the signing wallet.
// Returns the address to set as PLATFORM_ID.
export async function createPlatform({ wallet, user, web, img, feeBps = 25, creatorFeeBps = 50, admin }, step) {
  if (admin && admin !== user) throw new Error('Only the platform admin wallet (' + admin + ') may create the platform. Connect that wallet.');
  const { cfg, conn } = await open(net());
  const userKey = new PublicKey(user), program = launchProgram(), platformId = getPdaPlatformId(program, userKey).publicKey;
  if (await conn.getAccountInfo(platformId)) { step('Platform')('ok', 'This wallet already has a platform account'); return platformId.toBase58(); }
  const raydium = await loadRaydium(cfg, conn, userKey);
  const cpmm = await raydium.api.getCpmmConfigs(), first = cpmm.find((c) => c.index === 0) || cpmm[0];
  if (!first) throw new Error('Could not read the CPMM pool settings from Raydium.');
  const { transaction } = await raydium.launchpad.createPlatformConfig({
    programId: program, platformAdmin: userKey, platformClaimFeeWallet: userKey, platformLockNftWallet: userKey, platformVestingWallet: userKey,
    cpConfigId: new PublicKey(first.id), transferFeeExtensionAuth: userKey,
    migrateCpLockNftScale: { platformScale: new BN(0), creatorScale: new BN(0), burnScale: new BN(1000000) }, // all graduation liquidity is burned
    feeRate: new BN(Math.round(feeBps * 100)), creatorFeeRate: new BN(Math.round(creatorFeeBps * 100)),
    name: 'Mutant', web, img, txVersion: TxVersion.LEGACY
  });
  await signAndSend(step, conn, cfg, wallet, userKey, transaction, 'platform setup');
  return platformId.toBase58();
}

// Sends one batch of plain SOL transfers (made by the server's drop plan) from the connected wallet. The transaction holds nothing else,
// and this checks the amounts against the plan before asking the wallet. Returns the signature.
export async function dropSol({ wallet, user, transfers, label = 'Drop' }, step) {
  const userKey = new PublicKey(user), { cfg, conn } = await open(net());
  if (!transfers.length || transfers.length > 15) throw new Error('A batch holds between 1 and 15 transfers.');
  const total = transfers.reduce((a, t) => a + t.lamports, 0), bal = await conn.getBalance(userKey);
  if (bal < total + 20000) throw new Error('This wallet has ' + (bal / LAMPORTS_PER_SOL).toFixed(3) + ' SOL and this batch needs ' + (total / LAMPORTS_PER_SOL).toFixed(3) + ' SOL plus a small fee.');
  const tx = new Transaction();
  for (const t of transfers) { if (!(Number.isInteger(t.lamports) && t.lamports > 0)) throw new Error('Bad transfer amount.'); tx.add(SystemProgram.transfer({ fromPubkey: userKey, toPubkey: new PublicKey(t.to), lamports: t.lamports })); }
  return signAndSend(step, conn, cfg, wallet, userKey, tx, label);
}

// Fee claims. Raydium keeps fees in vaults until they are claimed. The creator claim sweeps the connected wallet's creator fees across all
// its launches; the platform claim only works from the platform's fee wallet. Both pay into a wrapped SOL account, which is unwrapped after.
async function claimFlow(kind, { wallet, user, platform }, step) {
  const userKey = new PublicKey(user), program = launchProgram(), platformKey = new PublicKey(platform || user);
  const { cfg, conn } = await open(net()), raydium = await loadRaydium({}, conn, userKey), before = await conn.getBalance(userKey);
  const out = kind === 'platform'
    ? await raydium.launchpad.claimVaultPlatformFee({ programId: program, platformId: platformKey, mintB: NATIVE_MINT, claimFeeWallet: userKey, txVersion: TxVersion.V0 })
    : await raydium.launchpad.claimCreatorFee({ programId: program, mintB: NATIVE_MINT, txVersion: TxVersion.V0 });
  const txs = out.transactions || (out.transaction ? [out.transaction] : []);
  if (!txs.length) throw new Error('Raydium built no claim transaction. There may be nothing to claim yet.');
  const opts = { user: userKey, mint: userKey, program, platform: platformKey, lamports: 0, first: false, claim: true };
  for (const tx of txs) await checkClaimTx(conn, tx, { user: userKey, program });
  // Custom error 2505 is Anchor's "must be greater than" check; with Left: 0 it means the vault holds nothing yet.
  let sigs;
  try { sigs = await sendBuilt(conn, wallet, { txs }, opts, step, kind === 'platform' ? 'Claim platform fees' : 'Claim creator fees'); }
  catch (e) { if (/"Custom":2505|0x9c9/.test(String((e && e.message) || e))) throw new Error('There are no fees to claim yet: the vault is empty. Fees build up as people trade your coins, then you can claim them.'); throw e; }
  // Claimed fees can land in the wallet's wrapped SOL account. Turning that back into plain SOL is a second, small transaction.
  const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, userKey), info = await conn.getAccountInfo(wsol);
  if (info) {
    const bal = await conn.getTokenAccountBalance(wsol).catch(() => null);
    if (bal && bal.value.amount !== '0') { const tx = new Transaction().add(createCloseAccountInstruction(wsol, userKey, userKey)); sigs.push(await signAndSend(step, conn, cfg, wallet, userKey, tx, 'unwrap the claimed SOL')); }
  }
  const after = await conn.getBalance(userKey);
  return { sigs, gainedSol: (after - before) / LAMPORTS_PER_SOL };
}
// What the fee vaults hold right now, in SOL: the connected wallet's creator fees (across all its launches) and the platform's. These are the amounts
// the claim buttons would collect. During Raydium's fee vault move both the old and the new vault address are read and added up. Null means the
// vault does not exist yet (nothing has ever been paid into it), which is zero.
export async function feesAvailable({ user, platform }) {
  const { conn } = await open(net()), program = launchProgram();
  const read = async (pair) => {
    const part = async (k) => { try { return Number((await conn.getTokenAccountBalance(new PublicKey(k.toBase58()))).value.amount) / LAMPORTS_PER_SOL; } catch (e) { return 0; /* no such account */ } };
    const oldV = await part(pair.sdk), newV = pair.upgraded.equals(pair.sdk) ? 0 : await part(pair.upgraded);
    return { total: oldV + newV, oldV, newV };
  };
  const c = await read(vaultPair.creator(program, new PublicKey(user), NATIVE_MINT)), out = { creatorSol: c.total, creatorOld: c.oldV, creatorNew: c.newV };
  if (platform) { const p = await read(vaultPair.platform(program, new PublicKey(platform), NATIVE_MINT)); out.platformSol = p.total; out.platformOld = p.oldV; out.platformNew = p.newV; }
  return out;
}
export const claimCreatorFees = (o, step) => claimFlow('creator', o, step);
export const claimPlatformFees = (o, step) => claimFlow('platform', o, step);
