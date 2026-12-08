'use strict';
// Which network the server is on, and what that changes. NETWORK=mainnet turns mainnet on; anything else is devnet.
// Each network reads only its own variables, so a mainnet RPC address can never be picked up by a devnet server or the other way round.
const E = require('../sim/evolution.js');
const network = () => (process.env.NETWORK === 'mainnet' ? 'mainnet' : 'devnet');
// Paths a coin can be registered under: live ones, measured in SOL, for this network (the concept paths are in USD and are not live).
const livePaths = () => E.loadPaths().filter((x) => x.network === network() && x.unit === 'SOL');
const defaultPath = () => (network() === 'mainnet' ? 'mainnet-standard' : 'devnet-fast');
// The raise target every coin launches with. Mainnet has one fixed value (the standard curve the mainnet path is built for); devnet lets the launcher pick.
const MAINNET_RAISE = () => +process.env.MAINNET_RAISE_SOL || 85;
const rpcPublic = () => (network() === 'mainnet' ? process.env.RPC_PUBLIC : process.env.DEVNET_RPC_PUBLIC) || null;
const rpcServer = () => {
  if (network() === 'mainnet') { if (!process.env.RPC_URL) throw new Error('NETWORK=mainnet needs RPC_URL (a private mainnet RPC).'); return process.env.RPC_URL; }
  return process.env.DEVNET_RPC_URL || 'https://api.devnet.solana.com';
};
module.exports = { network, livePaths, defaultPath, MAINNET_RAISE, rpcPublic, rpcServer };
