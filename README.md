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
| `NETWORK` | `mainnet` turns mainnet on (mainnet LaunchLab program, mainnet Raydium API, the `mainnet-standard` path, no airdrop). Anything else is devnet |
| `RPC_URL` | **mainnet only.** A private mainnet RPC for the server. A devnet server ignores it, and a mainnet server refuses to start work without it |
| `RPC_PUBLIC` | **mainnet only.** The RPC address sent to browsers. Use a separate, domain-restricted key; never the `RPC_URL` key |
| `PLATFORM_ADMIN` | the wallet allowed to create the platform account (the page refuses any other wallet) |
| `MAINNET_RAISE_SOL` | the fixed raise target for every mainnet coin (default 85, the standard curve the mainnet path is built for) |
| `LAUNCH_API_KEY` | optional: turns on `POST /api/launch` (off without it). Callers send it as the `x-api-key` header |
| `LAUNCHER_KEY` | optional: a hot wallet's secret key (base58 or the solana-keygen JSON array). Only needed if the server should sign launches itself. Keep little SOL in it |
| `LAUNCH_MAX_BUY_SOL`, `LAUNCH_MAX_PER_DAY` | optional caps on the first buy (default 0.5 SOL) and on API launches per day (default 20) |
| `FOUNDER_WALLET` | optional: the wallet whose first coin (registered on this server after the variable is set) becomes the founder coin. The creator is read from the coin's pool account on chain, and the pick is saved in `DATA_DIR/founder.json` so it never changes. Set it just before launching the founder coin |
| `FOUNDER_MINT` | optional: the mint address of the pad's own first coin, shown live on the home page and badged as the founder coin (it must be registered with this server) |
| `CRANK_INTERVAL` | seconds between price samples, default 15 |

The crank cannot read a graduated pool yet, so keep buys under the raise target (3 SOL by default).

## Genome, coin page, evolving image

Every coin has a genome computed from its mint address (`public/genome.js`: one of five microbe species, Crown virus, Phage, Bacillus, Spirillum or Amoeba, plus color, core count, surface pattern and strain code). It is stable and anyone can recompute it. The organism develops through five **forms** as the coin mutates: more spikes, legs, flagella, coils or reach, then a glowing aura and a golden orbit at the last form. `/coin/<mint>` shows the creature, genome, progress and mutation history, with buy and sell. `/creature/<mint>.svg` draws the current form. A coin launched without its own image gets a metadata file whose image follows that SVG, so wallets and explorers can show the evolution. That file is hosted by this site: it is our word, not enforced on chain, and wallets may cache it or not render SVG.

## Holder room, drop and vote

Coins at Phase 2 get a holder room and a drop ledger; Phase 3 adds a holder vote and a vesting schedule. Holders sign in by signing a message in their wallet (no transaction). Optional env `ROOM_SECRET` sets the token secret (otherwise generated in `DATA_DIR`). Paid drops are real SOL sent from the funder's own wallet and checked on chain; nothing is held in escrow. Vesting is a schedule only: no escrow exists yet. See DESIGN.md.

## Launch form

The launch form takes a logo (drag and drop, with a live preview), a name, symbol, description and optional website, X (Twitter) and Telegram links. Links are checked on the server: https only, X and Telegram links must be on those sites, and a bare handle becomes a profile link. They are saved in the coin's metadata file and shown on its coin page.

## Launch API

`POST /api/launch` with the `x-api-key` header (`LAUNCH_API_KEY`). JSON body: `name`, `symbol`, optional `description`, `image` (data URL), `website`, `twitter`, `telegram`, `raiseSol` (1 to 10, default 3), `buySol` (first buy, default 0), `pathId` (default `devnet-fast`), `creator`.

- **With `creator`** (a wallet address): the server builds the transactions and signs them with the new coin's own key, then returns them as base64 (`transactions`, `blockhash`, `lastValidBlockHeight`). You sign each with the creator wallet, send them in order, and `POST /api/register` with `mint`, `pool`, `name`, `symbol`, `pathId`, `metaId`. The server never holds that key.
- **Without `creator`**: the server signs with `LAUNCHER_KEY`, sends, and starts tracking the coin itself. The response has `signatures` and `registered`.

Every transaction passes the same guard as the launch page (create this one coin, spend at most the first buy). A coin launched this way is a normal LaunchLab coin: other wallets or apps buy it on its Raydium pool, and the tracker follows it once registered. `examples/launch.mjs` shows both modes. **Not yet run on devnet**; the Raydium SDK part could not be run where this was written.

**After launch.** The launch form has an "After launch" menu (GMGN, Padre, Dexscreener, Birdeye, or stay on the page). On mainnet it defaults to GMGN and remembers the last choice. A tab is opened during the Launch click, which is when browsers allow it, and points at the site as soon as the coin exists; if the launch fails the tab is closed, and if the browser blocks pop-ups a button appears instead. It is off on devnet, where those sites cannot see the coin. The same approach as SpamPad.

## The founder coin's look

The founder coin (`FOUNDER_MINT`) is drawn as its own species, Patient Zero: a gold and prismatic orb inside a double helix, with a seven-spike crown, a halo and orbiting satellites, and it still grows through all five forms. Ordinary coins can never get this species; it is only used when the server says a coin is the founder.

The coin page and the launch page's coin box have an **Open in…** dropdown: GMGN, Dexscreener, Birdeye, Raydium LaunchLab, Solana Explorer and Solscan. On devnet the first four are greyed out ("mainnet only"), because those sites cannot see devnet coins. `/api/config` reports `network` (`NETWORK=mainnet` flips it once the mainnet switch is built; it is `devnet` otherwise).

## Mainnet

`NETWORK=mainnet` switches the browser and the server together: the mainnet LaunchLab program (`LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj`), Raydium's mainnet API, mainnet explorer links, and no airdrop. Each network reads only its own variables (`DEVNET_RPC_URL` and `DEVNET_RPC_PUBLIC` on devnet, `RPC_URL` and `RPC_PUBLIC` on mainnet), and the server checks the RPC's genesis hash against `NETWORK` before it registers or builds anything.

Every mainnet coin uses one curve (1B supply, 793.1M sold, 85 SOL raise, starting near 28 SOL market cap) and the `mainnet-standard` path: mutations at 60, 150 and 300 SOL market cap, a 15 minute hold, at least 5 SOL raised, and a day to vote at the last stage. All three mutations happen before the curve fills (300 SOL cap is about 68 SOL raised). **These numbers are proposed defaults and have not been run.** Evolution after graduation is still not built.

To create the mainnet platform: deploy with `NETWORK=mainnet`, `PLATFORM_ID` empty and `PLATFORM_ADMIN` set, connect the admin wallet on the Launch page, press "Set up the platform", and put the printed `PLATFORM_ID` in the server's variables. The platform fee (25 bps), creator fee (50 bps) and the burn of all graduation liquidity are set at that moment.
