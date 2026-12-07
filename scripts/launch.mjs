// DEVNET test launch of a Mutant token on Raydium LaunchLab (ported from AnonPay's createCoinLaunchLab). NOT RUN HERE.
// Needs:  npm i --no-save @solana/web3.js bn.js @raydium-io/raydium-sdk-v2
//   KEYPAIR=<json key file, ~1 devnet SOL>  MUTANT_PLATFORM=<from scripts/platform.mjs>  node scripts/launch.mjs --name "Test Mutant" --symbol TMUT [--raise 3] [--buy 0.1]
//
// The curve is sized small on purpose. The devnet-test path evolves at 2 / 5 / 10 SOL market cap, so the token must START below 2 SOL.
// A pump.fun-style 85 SOL raise starts far above that. Keeping pump.fun's shape (793.1M of 1B sold) and shrinking the raise to a few SOL
// should scale the market cap down with it, but that is an assumption, so this script reads the pool back and warns if it is wrong.
import fs from 'node:fs';
import BN from 'bn.js';
import { Connection, Keypair, PublicKey, VersionedTransaction, LAMPORTS_PER_SOL, clusterApiUrl } from '@solana/web3.js';
import { DEV_API_URLS, DEVNET_PROGRAM_ID, LaunchpadPool, Raydium, TxVersion, getPdaLaunchpadConfigId, getPdaLaunchpadPoolId } from '@raydium-io/raydium-sdk-v2';

const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const NATIVE_MINT = new PublicKey('So11111111111111111111111111111111111111112');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const name = arg('name'), symbol = arg('symbol'), raiseSol = +arg('raise', 3), buySol = +arg('buy', 0), uri = arg('uri', '');
if (!name || !symbol) throw new Error('Pass --name and --symbol.');
if (!process.env.KEYPAIR || !process.env.MUTANT_PLATFORM) throw new Error('Set KEYPAIR and MUTANT_PLATFORM.');
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.KEYPAIR, 'utf8'))));
const conn = new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl('devnet'), 'confirmed');
if ((await conn.getGenesisHash()) === MAINNET_GENESIS) throw new Error('This script is devnet only.');
const bal = (await conn.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL;
if (bal < 0.06 + buySol) throw new Error(`Balance is ${bal.toFixed(3)} SOL; need about ${(0.06 + buySol).toFixed(2)}.`);

const programId = DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM, DECIMALS = 6, mint = Keypair.generate();
const raydium = await Raydium.load({ connection: conn, owner: payer, cluster: 'devnet', disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed', urlConfigs: { ...DEV_API_URLS, BASE_HOST: 'https://api-v3-devnet.raydium.io', OWNER_BASE_HOST: 'https://owner-v1-devnet.raydium.io' } });
raydium.api.fetchLaunchConfigs = async () => []; // we pass every number ourselves
const out = await raydium.launchpad.createLaunchpad({
  programId, platformId: new PublicKey(process.env.MUTANT_PLATFORM), configId: getPdaLaunchpadConfigId(programId, NATIVE_MINT, 0, 0).publicKey,
  mintA: mint.publicKey, decimals: DECIMALS, mintBDecimals: 9, name, symbol, uri, migrateType: 'cpmm', txVersion: TxVersion.V0,
  supply: new BN('1000000000000000'), totalSellA: new BN('793100000000000'), totalFundRaisingB: new BN(Math.round(raiseSol * 1e9)),
  createOnly: !(buySol > 0), buyAmount: new BN(Math.round(buySol * 1e9)), slippage: new BN(300), extraSigners: [mint]
});
const txs = out.transactions || (out.transaction ? [out.transaction] : []);
if (!txs.length) throw new Error('The Raydium SDK built no transaction.');
const needs = (tx, key) => tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures).some((k) => k.equals(key));
for (const tx of txs) {
  tx.sign([payer, ...(needs(tx, mint.publicKey) ? [mint] : [])]);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await conn.confirmTransaction(sig, 'confirmed'); console.log('sent', sig);
}
const pool = getPdaLaunchpadPoolId(programId, mint.publicKey, NATIVE_MINT).publicKey;
const p = LaunchpadPool.decode((await conn.getAccountInfo(pool)).data), n = (b) => Number(b.toString());
const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
const startCap = price * (n(p.supply) / 10 ** p.mintDecimalsA);
console.log(`\nmint ${mint.publicKey.toBase58()}\npool ${pool.toBase58()}\nstart market cap ${startCap.toFixed(3)} SOL, raise target ${(n(p.totalFundRaisingB) / 1e9).toFixed(2)} SOL`);
if (startCap >= 2) console.log('WARNING: the start cap is at or above the first stage threshold (2 SOL). Launch again with a smaller --raise.');
console.log(`\nWatch it evolve:\n  npm run crank -- --path devnet-test --pool ${pool.toBase58()} --id ${mint.publicKey.toBase58().slice(0, 12)}`);
