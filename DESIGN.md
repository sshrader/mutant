# Mutant - design (draft, status: NOT BUILT)

A launchpad for tokens that evolve. A token starts with a basic economic configuration; named stages ("genes") switch on when market milestones are reached. The rules are committed at launch and cannot be edited afterwards.

## Stages (illustrative thresholds)
| Market cap | Gene |
|---|---|
| $25K | First community event |
| $100K | New visual identity |
| $250K | Reward mechanism |
| $500K | Governance module |
| $1M | New ecosystem feature |

Thresholds are examples, not promises of price appreciation. Each token chooses its own at launch.

## MVP
- Three stages per token (events, identity change, one more low-risk unlock).
- Locked genome: thresholds and changes stored in a state account at launch.
- Public progress tracker per token.
- Not in the MVP: reward mechanism and governance (see risks).

## On-chain design (sketch)
- **Genome account** (PDA per token): token mint, stage list (threshold, change type, payload hash), current stage, price-source pool, hold duration, locked flag. Set once at launch.
- **Milestone registry**: lists the stages and which are expressed.
- **`express(stage)`**: permissionless. Succeeds only if the price condition has held for the required time. Applies only the change committed in the genome.
- **Identity change**: the token's metadata update authority is held by the Mutant program (a PDA), so it can apply only the pre-committed metadata. The security verifier can then treat this as "evolving, rules locked" rather than as mutable metadata.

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
