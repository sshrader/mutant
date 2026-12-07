# Mutant

A token launchpad where coins **evolve**. Every token launches with a basic setup and unlocks new features (its "genes") as the market reaches milestones, under rules written on-chain at launch.

**Status: concept.** The site is a landing page with a sample token and sample data; there is no on-chain code yet. See [DESIGN.md](DESIGN.md) for the plan and [design/](design/) for the original mockup.

## Run it
```
npm start        # serves public/ on $PORT (default 3000), no dependencies
npm test         # rules simulator (sim/) and server tests, no dependencies
```
Health check: `GET /api/health`.

## Deploy (Railway)
Connect this repo with the Root Directory empty. Railpack detects Node from `package.json` and runs `npm start`. No variables are needed.

Milestone values used in examples are illustrative, not promises of price appreciation. Nothing here is investment advice.

## Devnet test launch (scripts untested: no network or SDK where they were written)

```
npm i --no-save @solana/web3.js bn.js @raydium-io/raydium-sdk-v2
KEYPAIR=admin.json node scripts/platform.mjs                       # once; prints MUTANT_PLATFORM
KEYPAIR=me.json MUTANT_PLATFORM=<addr> node scripts/launch.mjs --name "Test Mutant" --symbol TMUT --raise 3 --buy 0.1
npm run crank -- --path devnet-test --pool <pool> --id <mint prefix>   # the launch script prints this line
```
Both scripts refuse mainnet. The launch is a 3 SOL raise on pump.fun's curve shape so the start market cap should sit under the 2 SOL first threshold; the script reads the pool back and warns if not. Trade against it (buy to push the cap past 2, 5, 10 SOL and hold) to watch stages express. The crank refuses a graduated pool, so keep the test below the raise target for now.
