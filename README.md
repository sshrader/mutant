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

## Devnet test on Railway (untested)

Set one variable on the Railway service: `TEST_TOKEN` (any long secret). Then open `/test.html`, paste the token, and:
1. note the wallet address it shows and fund it with devnet SOL (Airdrop button, or faucet.solana.com);
2. Create platform (once); 3. Launch; 4. use Buy SOL on the coin to push its market cap past 2 / 5 / 10 SOL and hold it.

The server keeps its own throwaway devnet wallet and runs the crank in-process, saving progress to `DATA_DIR` (add a volume and set `DATA_DIR` to keep the wallet and coins across redeploys). `SOLANA_RPC_URL` is optional (a Helius/QuickNode devnet URL avoids public rate limits). Devnet only; never fund that wallet with real SOL. The same code runs from a terminal: `node scripts/platform.mjs`, `node scripts/launch.mjs --name X --symbol Y`.

## Launch page (`/launch.html`)

The BurnPad way: connect your own wallet (Phantom etc., set to devnet, funded with devnet SOL) and it signs the LaunchLab launch; or pick "Use a fresh burner" for a throwaway key made in the browser. `npm run build` bundles `src/launch.mjs` into `public/launch.js` (Railway runs it on deploy). The platform must exist once: open `/test.html` with `TEST_TOKEN` set and press Create platform (or set `MUTANT_PLATFORM`). After a launch the page tells the server (`/api/register`) which coin to watch, and the server's crank reports stage and market cap back to the page. Untested on chain.
