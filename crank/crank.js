'use strict';
// The crank: samples a token's market cap and liquidity on a timer, keeps the samples, and tries to express the next stage
// using the same rules as sim/evolution.js. Anyone could run this; it only reads a price source and writes a progress file.
//
// A price source is { read(now) -> { cap, liquidity } | null }. Returning null means "no reading" (a gap), and nothing is stored.
const fs = require('fs'), path = require('path');
const E = require('../sim/evolution.js');

function safeId(id) { if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) throw new Error('bad id'); return String(id); }

function fileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (id) => path.join(dir, safeId(id) + '.json');
  return {
    load(id) { try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch (e) { return null; } },
    save(id, data) { const f = file(id), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, f); }
  };
}
function memoryStore() { const m = {}; return { load: (id) => (m[id] ? JSON.parse(JSON.stringify(m[id])) : null), save: (id, d) => { m[id] = JSON.parse(JSON.stringify(d)); } }; }

// pathDef: a path file (public/paths/*.json). id: what the progress file is called (the mint, or any label while testing).
function createCrank({ id, pathDef, source, store, onEvolve }) {
  safeId(id);
  const genome = E.genomeFromPath(pathDef);
  let data = store.load(id) || { id, pathId: pathDef.id, state: E.newState(), samples: [], events: [], lastReason: 'waiting for the first stage window to fill' };
  const keepFrom = (now) => now - genome.holdSeconds - genome.maxGapSeconds;

  // Takes the reading (or the error from taking it) and does the rest. A source may be sync (tests, mock) or async (the chain): use tick or tickAsync.
  function ingest(now, reading, err) {
    if (err) data.lastError = String(err.message || err);
    else if (reading && Number.isFinite(reading.cap) && Number.isFinite(reading.liquidity)) {
      delete data.lastError;
      data.samples.push({ t: now, cap: reading.cap, liquidity: reading.liquidity });
    } else if (reading) data.lastError = 'the price source returned a bad reading: ' + JSON.stringify(reading);
    // Drop old samples, but keep the newest one at or before the start of the window so the window start stays covered.
    const edge = keepFrom(now);
    let i = 0; while (i + 1 < data.samples.length && data.samples[i + 1].t <= edge) i++;
    data.samples = data.samples.slice(i);
    // One stage per tick, in order. A token at its final stage has nothing left to do.
    const r = E.express(genome, data.state, data.samples, now);
    if (r.expressed) {
      data.state = r.state;
      const stage = genome.stages[r.state.stage];
      data.events.push({ t: now, stage: r.state.stage, name: stage.name, cap: data.samples[data.samples.length - 1].cap });
      data.lastReason = 'evolved to ' + stage.name;
      // Something else may react to a mutation (take a snapshot of who holds the coin). A slow or failing hook never stops the crank.
      if (onEvolve) { try { Promise.resolve(onEvolve(data.events[data.events.length - 1])).catch((e) => console.error('onEvolve', id, e && e.message)); } catch (e) { console.error('onEvolve', id, e && e.message); } }
    } else data.lastReason = r.reason;
    store.save(id, data);
    return progress();
  }
  function tick(now) {
    let reading = null, err = null;
    try { reading = source.read(now); } catch (e) { err = e; }
    if (reading && typeof reading.then === 'function') { reading.catch(() => {}); throw new Error('this price source is async: use tickAsync'); }
    return ingest(now, reading, err);
  }
  async function tickAsync(now) {
    let reading = null, err = null;
    try { reading = await source.read(now); } catch (e) { err = e; }
    return ingest(now, reading, err);
  }

  function progress() {
    const s = data.state.stage, last = data.samples[data.samples.length - 1] || null, next = genome.stages[s + 1] || null;
    return {
      id: data.id, pathId: data.pathId, unit: pathDef.unit, network: pathDef.network,
      stage: s, stageName: genome.stages[s].name, nextStageName: next ? next.name : null, nextThreshold: next ? next.threshold : null,
      lastCap: last ? last.cap : null, lastLiquidity: last ? last.liquidity : null, lastSampleAt: last ? last.t : null,
      lastReason: data.lastReason, lastError: data.lastError || null, expressedAt: data.state.expressedAt, events: data.events,
      vestedFraction: E.vested(genome, data.state), sampleCount: data.samples.length
    };
  }
  return { tick, tickAsync, progress, genome, get data() { return data; } };
}

module.exports = { createCrank, fileStore, memoryStore, safeId };
