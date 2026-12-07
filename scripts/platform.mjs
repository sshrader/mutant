// One-time DEVNET setup: creates the Mutant platform on Raydium LaunchLab (copied from AnonPay's scripts/launchlab-platform.mjs, trimmed).
// NOT RUN HERE. Needs:  npm i --no-save @solana/web3.js bn.js @raydium-io/raydium-sdk-v2
//   KEYPAIR=<json key file of the platform admin wallet, funded with ~0.1 devnet SOL>  node scripts/platform.mjs
// Prints MUTANT_PLATFORM=<address>. Each wallet can create only one platform. Refuses mainnet.
import fs from 'node:fs';
import BN from 'bn.js';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from '@solana/web3.js';
import { DEV_API_URLS, DEVNET_PROGRAM_ID, Raydium, TxVersion, getPdaPlatformId } from '@raydium-io/raydium-sdk-v2';

const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
if (!process.env.KEYPAIR) throw new Error('Set KEYPAIR to a JSON key file.');
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.KEYPAIR, 'utf8'))));
const connection = new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl('devnet'), 'confirmed');
if ((await connection.getGenesisHash()) === MAINNET_GENESIS) throw new Error('This script is devnet only.');
if ((await connection.getBalance(admin.publicKey)) < 0.05 * LAMPORTS_PER_SOL) throw new Error('Fund ' + admin.publicKey.toBase58() + ' with at least 0.05 devnet SOL.');
const programId = DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM;
const platformId = getPdaPlatformId(programId, admin.publicKey).publicKey;
if (await connection.getAccountInfo(platformId)) { console.log('Platform already exists.\nMUTANT_PLATFORM=' + platformId.toBase58()); process.exit(0); }

const list = (await (await fetch('https://api-v3-devnet.raydium.io/main/cpmm-config')).json()).data || [];
const pick = list.find((c) => c.index === 0) || list[0];
if (!pick) throw new Error('Could not read Raydium CPMM configs.');
const raydium = await Raydium.load({ connection, owner: admin, cluster: 'devnet', disableFeatureCheck: true, disableLoadToken: true, urlConfigs: { ...DEV_API_URLS, BASE_HOST: 'https://api-v3-devnet.raydium.io', OWNER_BASE_HOST: 'https://owner-v1-devnet.raydium.io' } });
// Rates are out of 1,000,000 (1% = 10,000). 0.25% platform fee, 0.5% creator fee. The graduation LP is all burned.
const { execute, extInfo } = await raydium.launchpad.createPlatformConfig({
  programId, platformAdmin: admin.publicKey, platformClaimFeeWallet: admin.publicKey, platformLockNftWallet: admin.publicKey,
  platformVestingWallet: PublicKey.default, cpConfigId: new PublicKey(pick.id), transferFeeExtensionAuth: admin.publicKey,
  creatorFeeRate: new BN(5000), feeRate: new BN(2500),
  migrateCpLockNftScale: { platformScale: new BN(0), creatorScale: new BN(0), burnScale: new BN(1000000) },
  name: 'Mutant', web: process.env.PUBLIC_URL || 'https://mutant.example', img: (process.env.PUBLIC_URL || 'https://mutant.example') + '/favicon.svg', txVersion: TxVersion.V0
});
const sent = await execute({ sendAndConfirm: true });
console.log('Platform created:', sent.txId || JSON.stringify(sent));
console.log('MUTANT_PLATFORM=' + extInfo.platformId.toBase58());
