// CLI for the one-time devnet platform setup. Same code as the /test.html page. KEYPAIR=<file> optional (else the server wallet in DATA_DIR).
import { status, createPlatform } from '../lib/devnet.mjs';
console.log(await status().then((s) => `wallet ${s.address} (${s.balanceSol} SOL)`));
console.log(await createPlatform());
