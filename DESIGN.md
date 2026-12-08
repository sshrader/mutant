# Mutant - design (draft, status: NOT BUILT)

A launchpad for tokens that evolve. A token starts with a basic economic configuration; named stages ("genes") switch on when market milestones are reached. The rules are committed at launch and cannot be edited afterwards.

## Stages (illustrative thresholds)
Five forms, reached at four milestones. Each token's creature or art evolves with its stage.
| Stage | Reached at | Unlock |
|---|---|---|
| 1. Base | launch | Core token launched, roadmap committed on-chain |
| 2. Mutation I | $25K market cap | First community event |
| 3. Mutation II | $100K | New visual identity |
| 4. Transcendence | $500K | Reward mechanism |
| 5. Ascension | $1M | Governance and one new ecosystem feature |

Thresholds are examples, not promises of price appreciation. Each token chooses its own at launch. (An earlier draft had five milestones at $25K, $100K, $250K, $500K and $1M; the site now uses the five-form scheme above.)

## MVP
- Three evolution stages per token (events and an identity change first).
- Locked genome: thresholds and changes stored in a state account at launch.
- Public progress tracker per token.
- Not in the MVP: reward mechanism and governance (see risks).

## On-chain design (sketch)
- **Genome account** (PDA per token): token mint, stage list (threshold, change type, payload hash), current stage, price-source pool, hold duration, locked flag. Set once at launch.
- **Milestone registry**: lists the stages and which are expressed.
- **`express(stage)`**: permissionless. Succeeds only if the price condition has held for the required time. Applies only the change committed in the genome.
- **Identity change**: the token's metadata update authority is held by the Mutant program (a PDA), so it can apply only the pre-committed metadata. The security verifier can then treat this as "evolving, rules locked" rather than as mutable metadata.

## Evolution step ideas
**Identity (low risk, MVP):** art/name-card swap per stage from art committed at launch; early-holder badges ("there at stage 2").
**Branching:** at stage 3 holders pick between two forms (vote, or the winning on-chain metric such as buy volume vs holder count), so every token's path differs.
**Money mechanics (legal review first):**
- *Milestone vesting*: the creator allocation unlocks per stage instead of by time, so the team is paid only as the token grows.
- *Fee-funded rewards*: a share of the platform fee fills a holder reward pool (answers "where do rewards come from").
- *Staged burns or buybacks*: a set slice of treasury burns at a stage.
**Rule choice:** stages are one-way. A price drop never undoes an unlock.

## LaunchLab integration (from Raydium's docs; verify against the current IDL before building)
- Flow: bonding curve, then automatic migration to a Raydium pool when the raise target is reached. After graduation, curve buy/sell reject and trading continues on the pool. Launch with `migrateType: 'cpmm'` only: CPMM and CLMM keep an observation account (a ring buffer of cumulative price samples usable for a manipulation-resistant TWAP); AMM v4 does not.
- Platform PDA: Mutant can register its own platform (own branding, platform fee, migration parameters) without a separate program. The platform fee destination receives the platform's cut before and after migration; this is the natural funding source for a reward pool. This is when `PLATFORM_ID` becomes needed.
- Vesting in LaunchLab is time-based (up to 30% of supply, cliff plus linear unlock). Milestone vesting therefore means Mutant's own program holds the creator allocation and releases it by stage.
- Creator fees: a pre-migration vault, and a post-migration Fee Key NFT. A Fee Key NFT could be held by Mutant's program.
- Price source: use the pool's observation account on-chain. The API's `priceUsd` is computed off-chain and is not safe as an on-chain oracle.
- **Open:** stages reached before graduation (for example $25K) have no pool observation account. Read curve state and have Mutant checkpoint its own samples. Not yet confirmed.

## Expression rule (modeled and tested in `sim/`)
A stage can be expressed (by anyone) only if all hold:
1. It is the next stage in order (one at a time, never backwards).
2. Market cap stayed at or above the threshold for at least 90% of the hold window (for example 1 hour).
3. Liquidity stayed at or above a minimum for the whole window.
4. Price samples cover the window with no gap larger than the maximum.
Finding from the simulator: a plain time-weighted average is not enough. A 10-minute pump to a huge market cap near the end of the window drags the average over the threshold, so the rule uses time-above-threshold instead.

## Evolution paths (`public/paths/*.json`)
A path is a ready-made genome: stages, thresholds, hold window, minimum liquidity, sample-gap limit, and creator vesting tranches. The site previews them; `sim/` validates them (`npm test`) and `npm run simulate -- <id>` prints a simulated climb.
| Path | Stages | Notes |
|---|---|---|
| `classic-5` | 5 forms, $25K / $100K / $500K / $1M | Full roadmap. Reward and governance stages are flagged `needsLegalReview`. |
| `fork` | 4 forms, branch at Mutation II | Two options (Crystal or Venom), chosen once by a metric fixed at launch. |
| `hardened-3` | 3 forms, $25K / $100K | Identity and events only, longer hold window (2h) and 95% time-above rule, higher liquidity floor. No money mechanics. |
| `devnet-test` | 4 forms, 2 / 5 / 10 SOL | SOL units, 5-minute window, 2-minute max gap: every stage reachable with free devnet SOL. |

Path files are definitions only. Nothing launches from them yet.

## Devnet test launch (what is still needed)
Done: path definitions, rules simulator, site preview.
Still needed before a real devnet launch:
1. **Launcher:** port QPAD's LaunchLab launcher (wallet-signed, Phantom) into Mutant, set to devnet and a small raise target, `migrateType: 'cpmm'`.
2. **Price reading:** decide how stage checks read price before graduation (curve state plus our own samples) and after (pool observation account).
3. **Evolution program:** on-chain `express`, state account, milestone vesting. Until it exists, a devnet test can launch a token and exercise the price reading, but stages are tracked off-chain (a small crank script using the same rules as `sim/`).
4. **Crank script:** samples price every minute, evaluates the `devnet-test` rules, and writes progress to the site. This lets us run scenarios (b) to (d) in the testing plan without the on-chain program.

## Testing plan
- **Level 0, done: rules simulator** (`sim/evolution.js`, `npm test`). 12 tests: normal climb, brief pump, short vs long dip, thin liquidity, sparse samples, ordering, irreversibility, final stage, vesting, bad genomes. It models the rules only, not the chain.
- **Level 1: program unit tests** once the on-chain program exists (state layout, `express` checks, vesting release). Needs a Rust toolchain with network access.
- **Level 2: devnet.** Launch a test token on LaunchLab (devnet) with a small raise target. Then: (a) climb honestly with test SOL and confirm each stage expresses; (b) pump and dump in one window, confirm nothing expresses; (c) drain liquidity mid-window, confirm it blocks; (d) skip the crank for longer than the maximum gap, confirm it blocks; (e) read the pool observation account after graduation and compare with the simulator; (f) confirm creator vesting releases only on expression.
- **Level 3: mainnet dry run** with tiny amounts, only after an audit and legal review of the reward and governance stages.
- **Needed before Level 2:** a launcher for Mutant (QPAD's `src/launch.js` is the starting point) and a decision on curve-state reading for pre-graduation stages.

## Hard problems
1. **Market cap is not on-chain.** Read a time-weighted price from a pool, require minimum liquidity, and require the level to hold for a set time. Without this, a brief pump on a thin pool triggers a stage.
2. **Tokens cannot gain features after creation.** Token-2022 extensions are fixed at mint, so new features live in the Mutant program and state, wrapping the token.
3. **Rewards need a funding source** (for example a share of fees set at launch) before any reward is promised.
4. **Legal.** Rewards and governance tied to price milestones may create profit-expectation or securities issues. Get legal review before those stages go to mainnet. A disclaimer alone does not settle it.
5. **Governed vs locked.** Locked rules are simpler and more verifiable. Governance adds a moving part to build and audit.

## Open questions
- Launch venue: build on Raydium LaunchLab / pump.fun, or run an own bonding curve?
- Price source and minimum-liquidity rule.
- Framework (Pinocchio worked for the QPAD vault draft; Anchor is the alternative).
- Name and domain ("Mutant" is a working name).

## Relation to QPAD
Separate product with its own brand. The QPAD verifier (security grades from chain data) can be reused later as a trust layer on launched tokens.

## The crank (built, `crank/`)

`npm run crank -- --scenario honest|pump|thin|gap|crash` runs the devnet-test rules against a simulated price feed with a fake clock.
`crank/crank.js` samples a price source on a timer, prunes old samples, tries to express one stage per tick with the same code as `sim/`, and saves progress to `DATA_DIR/progress/<id>.json`. The server serves it at `/api/progress/<id>`.

Live reading (`crank/chain-source.mjs`, **not run**): before graduation, price comes from the LaunchLab curve account, using the decode and formula already working in AnonPay (`launchlabCurve`): `(virtualB + realB) / (virtualA - realA)`, market cap = price × supply, liquidity = SOL raised into the curve. This answers the earlier open question about stages reached before graduation: read the curve account directly and keep our own samples.
**Still open:** after graduation the curve is frozen, so the source refuses and the CPMM pool must be read. And the curve numbers for a devnet test must put the starting market cap below the first threshold (2 SOL), which a pump.fun-style 85 SOL raise will not (check the start cap the SDK produces before launching).

## What a mutation does (phase plan)

Each phase has a distinct feel, and an unlock people can name. "Live" means built and running; "Planned" means designed but not built, and the site labels it that way.

| Phase | Unlock | Status |
|---|---|---|
| Base | Core token launched | Live |
| Phase 1 (Mutation I) | **First event and Witness badge.** The mutation is announced on the activity feed with a shareable card (SVG, or PNG made in the browser). Every wallet holding the coin at that moment is recorded as a Witness. | Live |
| Phase 2 (Mutation II) | **Holder room and drop.** A private holders-only room (gated by token balance) and a share of a mutation reward pool. | Planned |
| Phase 3 (Mutation III) | **The vote and the final vesting tranche.** Holders vote where the pool goes; the creator's last vesting tranche unlocks. | Planned |

How the live parts work:
- The crank calls an `onEvolve` hook when a mutation is expressed. `lib/chain.mjs` takes a holder snapshot: every token account of the mint, program-owned accounts skipped (the pool vault), balances summed per wallet, top 100 kept. Stored in `DATA_DIR/witness/<id>.json`.
- `/api/feed` merges births and mutations across coins. `/card/<mint>/<stage>.svg` draws the card. The coin page shows witness counts, a Card link and a PNG button (the PNG is rendered in the browser, no server image tools).

What is not solved: a holder snapshot is one moment and can be gamed by buying right before a mutation, so the badge is a record and the drop (Phase 2) must require a minimum holding time. Creator vesting by phase needs an escrow program (LaunchLab's own vesting is a fixed schedule); the creator-fee routing idea is unverified.

## Phase 2 and 3 status (built)

| Unlock | State | Notes |
|---|---|---|
| Wallet sign-in | Live | Wallet signs a message (no transaction). Server verifies ed25519, checks the wallet holds the coin, issues a 2 h token. `ROOM_SECRET` env sets the signing secret; otherwise one is created in `DATA_DIR/secret.txt`. |
| Holder room (Phase 2) | Live | Needs sign-in and a balance above zero. 280 chars, one post per 5 s, last 200 kept in `DATA_DIR/rooms`. Not end-to-end private: the server can read it. |
| Drop ledger and paid drops (Phase 2) | Live, paid by a funder | Eligible = in both the Phase 1 and Phase 2 witness lists; weight = the smaller balance, which closes the buy-just-before-a-snapshot trick. A signed-in wallet can pay a drop of real SOL from its own wallet: the server plans the split, the wallet sends it in batches of up to 15 transfers, and the server checks each batch on chain (signer, amounts, nothing but SOL transfers, one transaction per batch) before recording it. Shares under 0.001 SOL are left out. Nothing is held in escrow, so a drop only happens if someone chooses to pay it. |
| Vote (Phase 3) | Live, no effect | Weighted by Phase 3 snapshot balance, one vote per wallet (changeable), window = `voteSeconds` from the Phase 3 event. Nothing acts on the result. |
| Creator vesting | Schedule only | Shown from `creatorTranches`. Needs an on-chain escrow program to enforce; not built and cannot be tested here. |

Drop limits: if the wallet pays a batch but the record call fails five times, the batch is on chain but unrecorded and the page says not to pay it again; a dedicated re-check by signature is not built. The vote is advice, because nothing ties the payment to the winning option.

Limits: witness lists keep the top 1000 holders. Rooms and votes are stored on the server volume. Funded drops and escrow are the next real build.

## Claiming fees (works on devnet and mainnet; the Fees box shows what the vaults hold first. Confirmed on mainnet 2026-12-08 with the newer vault addresses, which the claim retries with when the old vault is empty. Post-graduation Fee Key claims not built)

The Launch page has a Fees box with two buttons. Creator claim: `claimCreatorFee` sweeps the connected wallet's creator fees across all its launches (it is keyed by quote mint, not by coin). Platform claim: `claimVaultPlatformFee`, which only works from the platform's fee wallet. Both pay into a wrapped SOL account, which the page then closes to turn it back into plain SOL (a second wallet approval). A claim goes through the same dry run and wallet checks as a buy; the guard allows only the launch program, called with the signer's wallet among its accounts, and no SOL leaving the wallet beyond account rent. Raydium is moving the fee vaults to new addresses between 2026-12-07 and 2026-12-21; the existing vault-address swap is applied to claims too. This page has not run against a real claim yet. After graduation, fees come from LP trading and need the Fee Key NFT; that is not built.
