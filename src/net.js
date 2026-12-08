// Which Solana network this page or server is working on, and the pieces of the Raydium SDK setup that differ between them.
// The browser learns the network from /api/config (window.MUTANT_NET); the server takes it from NETWORK. Anything but "mainnet" is devnet.
import { PublicKey } from '@solana/web3.js';
import { DEVNET_PROGRAM_ID, DEV_API_URLS } from '@raydium-io/raydium-sdk-v2';

export const MAINNET_PROGRAM = 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj'; // Raydium LaunchLab on mainnet
export const net = () => (globalThis.MUTANT_NET === 'mainnet' ? 'mainnet' : 'devnet');
export const isMain = () => net() === 'mainnet';
export const launchProgram = () => (isMain() ? new PublicKey(MAINNET_PROGRAM) : DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM);
// Options for Raydium.load that depend on the network (mainnet uses the SDK's default API addresses).
export const rayOpts = () => (isMain() ? { cluster: 'mainnet' } : { cluster: 'devnet', urlConfigs: DEV_API_URLS });
