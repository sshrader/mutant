// Launch a Mutant coin from a script, and (optionally) buy it from other wallets.
//   MUTANT_URL=https://mutant-pad.xyz MUTANT_API_KEY=... node examples/launch.mjs "My Coin" MYC
// Without CREATOR_KEYPAIR the server signs with its own LAUNCHER_KEY. With CREATOR_KEYPAIR (a solana-keygen JSON file) the
// server only builds the transactions and THIS script signs them, so the key never leaves your machine.
import fs from 'node:fs';
import { Connection, Keypair, VersionedTransaction } from '@solana/web3.js';

const base = (process.env.MUTANT_URL || 'http://localhost:3000').replace(/\/$/, ''), apiKey = process.env.MUTANT_API_KEY;
const [name = 'Test Coin', symbol = 'TEST'] = process.argv.slice(2);
const post = async (p, body, headers = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + (j.error || r.status)); return j; };

const kp = process.env.CREATOR_KEYPAIR ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.CREATOR_KEYPAIR, 'utf8')))) : null;
const out = await post('/api/launch', { name, symbol, description: 'Launched from a script', raiseSol: 3, buySol: 0.1, twitter: '', ...(kp ? { creator: kp.publicKey.toBase58() } : {}) }, { 'x-api-key': apiKey });

if (out.mode === 'unsigned') {
  const conn = new Connection(process.env.RPC_URL || 'https://api.devnet.solana.com', 'confirmed');
  for (const b64 of out.transactions) {
    const tx = VersionedTransaction.deserialize(Buffer.from(b64, 'base64'));
    tx.sign([kp]); // adds the creator's signature next to the coin key's; do not change the blockhash
    const sig = await conn.sendRawTransaction(tx.serialize());
    await conn.confirmTransaction({ signature: sig, blockhash: out.blockhash, lastValidBlockHeight: out.lastValidBlockHeight }, 'confirmed');
    console.log('sent', sig);
  }
  await post('/api/register', { mint: out.mint, pool: out.pool, name, symbol, pathId: out.pathId, metaId: out.metaId });
}
console.log('coin', out.mint, '\n' + (out.coinPage || base + '/coin/' + out.mint));
