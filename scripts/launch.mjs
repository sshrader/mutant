// CLI devnet launch. Same code as the /test.html page.  node scripts/launch.mjs --name "Test Mutant" --symbol TMUT [--raise 3] [--buy 0.1]
import { launch } from '../lib/devnet.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const r = await launch({ name: arg('name'), symbol: arg('symbol'), raise: +arg('raise', 3), buy: +arg('buy', 0) }, console.log);
console.log(r); if (r.warning) console.log('WARNING:', r.warning);
process.exit(0); // the crank timer would otherwise keep this alive; run `npm run crank -- --pool ...` to watch
