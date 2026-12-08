// Checks every built launch transaction before the wallet is asked to approve it.
// It refuses anything beyond: create this one coin on this platform, and spend at most the first buy from this wallet.
import { ComputeBudgetProgram, PublicKey, SystemProgram } from '@solana/web3.js';
import { ASSOCIATED_TOKEN_PROGRAM_ID, NATIVE_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';

export const MAX_BATCH = 3;
const RENT_SLACK = 10_000_000n; // 0.01 SOL, for the rent of a wrapped SOL account a buy opens

// A fee claim: no coin and no spending. The launch program may be called, but only with this wallet among the accounts it names.
export async function checkClaimTx(conn, tx, { user, program }) {
  const tables = [];
  for (const l of tx.message.addressTableLookups || []) {
    const t = (await conn.getAddressLookupTable(l.accountKey)).value;
    if (!t) throw new Error('Could not read a lookup table used by the claim.');
    tables.push(t);
  }
  inspect(tx.message, tx.message.getAccountKeys({ addressLookupTableAccounts: tables }), { user, mint: user, program, platform: user, lamports: 0, first: false, claim: true });
}

export async function checkLaunchTx(conn, tx, { user, mint, program, platform, lamports, first }) {
  const msg = tx.message;
  const tables = [];
  for (const l of msg.addressTableLookups || []) {
    const t = (await conn.getAddressLookupTable(l.accountKey)).value;
    if (!t) throw new Error('Could not read a lookup table used by the launch.');
    tables.push(t);
  }
  inspect(msg, msg.getAccountKeys({ addressLookupTableAccounts: tables }), { user, mint, program, platform, lamports, first });
}

export function inspect(msg, keys, { user, mint, program, platform, lamports, first, claim }) {
  const refuse = (why) => { throw new Error('Refusing to sign: ' + why); };
  const signers = msg.staticAccountKeys.slice(0, msg.header.numRequiredSignatures);
  if (!signers[0].equals(user)) refuse('your wallet is not the fee payer.');
  if (signers.some((k) => !k.equals(user) && !k.equals(mint))) refuse('an unexpected extra signer.');
  const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, user);
  const mine = [wsol]; // wrapped SOL accounts that belong to this wallet: its own wrapped SOL account, plus any this transaction creates
  const isMine = (k) => mine.some((m) => m.equals(k));
  const isToken = (k) => k.equals(TOKEN_PROGRAM_ID) || k.equals(TOKEN_2022_PROGRAM_ID);
  let launches = 0, spent = 0n;
  const why = (ix, accts, data) => ' (program ' + ix + ', type ' + (data.length >= 4 ? new DataView(data.buffer, data.byteOffset).getUint32(0, true) : data[0]) + ', accounts ' + accts.slice(0, 3).map((k) => k.toBase58().slice(0, 6)).join('/') + ')';
  for (const ix of msg.compiledInstructions) {
    const id = keys.get(ix.programIdIndex), accts = ix.accountKeyIndexes.map((i) => keys.get(i)), data = Uint8Array.from(ix.data);
    if (id.equals(ComputeBudgetProgram.programId) || id.equals(ASSOCIATED_TOKEN_PROGRAM_ID)) continue;
    if (id.equals(SystemProgram.programId)) {
      // SOL may only leave this wallet to fund its own wrapped SOL account: a plain transfer (2) into it, or creating a new token account
      // (0 create, 3 create with seed) that the token program owns. Everything counts toward the SOL limit below.
      const view = new DataView(data.buffer, data.byteOffset), type = view.getUint32(0, true);
      if (!accts[0].equals(user)) refuse('an unexpected SOL source' + why('system', accts, data) + '.');
      if (type === 2 && data.length === 12 && isMine(accts[1])) spent += view.getBigUint64(4, true);
      else if (type === 0 && data.length === 52 && isToken(new PublicKey(data.slice(20, 52)))) { spent += view.getBigUint64(4, true); mine.push(accts[1]); }
      else if (type === 3) {
        const seedLen = Number(view.getBigUint64(36, true)), at = 44 + seedLen;
        if (data.length !== at + 48 || !isToken(new PublicKey(data.slice(at + 16, at + 48)))) refuse('an unexpected SOL transfer' + why('system', accts, data) + '.');
        spent += view.getBigUint64(at, true); mine.push(accts[1]);
      } else refuse('an unexpected SOL transfer' + why('system', accts, data) + '.');
    } else if (isToken(id)) {
      // 1, 16 and 18 set up a wrapped SOL account, 17 = SyncNative, 9 = CloseAccount: only to unwrap this wallet's own wrapped SOL back to this wallet.
      const t = data[0], setup = (t === 1 || t === 16 || t === 18) && accts.length >= 1 && isMine(accts[0]);
      const unwrap = t === 9 && data.length === 1 && isMine(accts[0]) && accts[1].equals(user) && accts[2].equals(user);
      if (t !== 17 && !setup && !unwrap) refuse('an unexpected token instruction' + why('token', accts, data) + '.');
    } else if (id.equals(program) && claim) {
      if (!accts.some((k) => k.equals(user))) refuse('the claim does not name your wallet.');
      launches++;
    } else if (id.equals(program)) {
      if (!accts.some((k) => k.equals(platform))) refuse('the launch does not use this platform.');
      if (!accts.some((k) => k.equals(mint))) refuse('the launch is for a different coin.');
      launches++;
    } else refuse('an unknown program (' + new PublicKey(id).toBase58() + ').');
  }
  if (spent > BigInt(lamports.toString()) + RENT_SLACK) refuse('it moves more SOL than your buy (' + spent + ' lamports, limit ' + (BigInt(lamports.toString()) + RENT_SLACK) + ').');
  if (first && !launches) refuse('there is no launch instruction.');
}
