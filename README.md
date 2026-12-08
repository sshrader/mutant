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

## Launching (devnet, untested on chain)

A single launch from your own connected wallet (Phantom, Solflare), the way SpamPad and AnonPay do it. There is no server wallet and no burner. The wallet approves the launch and the first buy; the browser checks the transaction first (`src/guard.js`: only this coin, on this platform, no more SOL than the first buy). `npm run build` bundles `src/launch.js` to `public/launch.js` (Railway runs it on deploy).

One-time setup, by the site owner: open the site, connect the wallet that should earn the platform fee, press **Set up the platform**, copy the printed `PLATFORM_ID`, set it on Railway and redeploy. After that anyone can launch. After a launch the browser tells the server (`/api/register`) to watch the coin; the server reads the chain itself and runs the crank on it.

| Variable | Meaning |
|---|---|
| `PLATFORM_ID` | Mutant's LaunchLab platform account (from the setup button) |
| `DEVNET_RPC_URL` | optional private devnet RPC for the server's crank (the public one is rate limited) |
| `DEVNET_RPC_PUBLIC` | optional RPC the browser should use (avoid a key you cannot expose) |
| `PUBLIC_URL` | the site's https address, used in the platform's metadata |
| `DATA_DIR` | a volume path, to keep the coin list and progress across redeploys |
| `FOUNDER_MINT` | optional: the mint address of the pad's own first coin, shown live on the home page and badged as the founder coin (it must be registered with this server) |
| `CRANK_INTERVAL` | seconds between price samples, default 15 |

The crank cannot read a graduated pool yet, so keep buys under the raise target (3 SOL by default).

## Genome, coin page, evolving image

Every coin has a genome computed from its mint address (`public/genome.js`: one of five microbe species, Crown virus, Phage, Bacillus, Spirillum or Amoeba, plus color, core count, surface pattern and strain code). It is stable and anyone can recompute it. The organism develops through five **forms** as the coin mutates: more spikes, legs, flagella, coils or reach, then a glowing aura and a golden orbit at the last form. `/coin/<mint>` shows the creature, genome, progress and mutation history, with buy and sell. `/creature/<mint>.svg` draws the current form. A coin launched without its own image gets a metadata file whose image follows that SVG, so wallets and explorers can show the evolution. That file is hosted by this site: it is our word, not enforced on chain, and wallets may cache it or not render SVG.

## Holder room, drop and vote

Coins at Phase 2 get a holder room and a drop ledger; Phase 3 adds a holder vote and a vesting schedule. Holders sign in by signing a message in their wallet (no transaction). Optional env `ROOM_SECRET` sets the token secret (otherwise generated in `DATA_DIR`). Paid drops are real SOL sent from the funder's own wallet and checked on chain; nothing is held in escrow. Vesting is a schedule only: no escrow exists yet. See DESIGN.md.

## Launch form

The launch form takes a logo (drag and drop, with a live preview), a name, symbol, description and optional website, X (Twitter) and Telegram links. Links are checked on the server: https only, X and Telegram links must be on those sites, and a bare handle becomes a profile link. They are saved in the coin's metadata file and shown on its coin page.

## The founder coin's look

The founder coin (`FOUNDER_MINT`) is drawn as its own species, Patient Zero: a gold and prismatic orb inside a double helix, with a seven-spike crown, a halo and orbiting satellites, and it still grows through all five forms. Ordinary coins can never get this species; it is only used when the server says a coin is the founder.
