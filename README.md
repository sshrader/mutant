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
