// Live price source for a Raydium LaunchLab pool. NOT RUN HERE (no network, SDK not installed in this repo): the curve read is
// copied from the working launchlabCurve() in sshrader/AnonPay (src/launch.mjs). Needs:  npm i @solana/web3.js @raydium-io/raydium-sdk-v2
//
// Before graduation (pool.status === 0) the price comes from the curve itself:
//   price (SOL per token) = (virtualB + realB) / (virtualA - realA) * 10^(decimalsA - decimalsB)    [constant-product config only]
//   market cap            = price * supply
//   liquidity             = realB, the SOL raised into the curve so far (a stand-in for pool depth)
// After graduation the curve account is frozen, so reading it would report a stale price forever. That is why this refuses
// instead of guessing: the CPMM pool (and its observation account) must be read next. See DESIGN.md.
export async function chainSource({ rpcUrl, poolAddress }) {
  const { Connection, PublicKey } = await import('@solana/web3.js');
  const { LaunchpadPool } = await import('@raydium-io/raydium-sdk-v2');
  const conn = new Connection(rpcUrl, 'confirmed'), key = new PublicKey(poolAddress);
  return {
    async read() {
      const info = await conn.getAccountInfo(key);
      if (!info) throw new Error('pool account not found');
      const p = LaunchpadPool.decode(info.data);
      if (p.status !== 0) throw new Error('pool has graduated: read the CPMM pool instead (not built yet)');
      const n = (b) => Number(b.toString());
      const price = (n(p.virtualB) + n(p.realB)) / (n(p.virtualA) - n(p.realA)) * Math.pow(10, p.mintDecimalsA - p.mintDecimalsB);
      return { cap: price * (n(p.supply) / Math.pow(10, p.mintDecimalsA)), liquidity: n(p.realB) / 1e9 };
    }
  };
}
