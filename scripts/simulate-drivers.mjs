import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const [baseUrl = 'http://localhost:18082', driverArg = '600', roundArg = '10'] = process.argv.slice(2);
const driverCount = Number(driverArg);
const rounds = Number(roundArg);
if (!Number.isSafeInteger(driverCount) || driverCount < 500 ||
    !Number.isSafeInteger(rounds) || rounds < 1) {
  throw new Error('Usage: node scripts/simulate-drivers.mjs [location URL] [drivers >= 500] [rounds >= 1]');
}

const api = new URL('/api/v1/locations/drivers/', baseUrl);
const prefix = `sim-${randomUUID()}-`;
const drivers = Array.from({ length: driverCount }, (_, index) => ({
  driverId: prefix + index,
  latitude: 37.7749 + (index % 25 - 12) * 0.0015,
  longitude: -122.4194 + (Math.floor(index / 25) % 25 - 12) * 0.0015,
}));
const batchCount = 30;
const samples = [];
const updateSamples = [];
let completedUpdates = 0;
let attemptedBatches = 0;

async function request(path, options) {
  const response = await fetch(new URL(path, api), {
    ...options,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`${options?.method ?? 'GET'} ${path} returned ${response.status}: ${body}`);
  }
  return response;
}

async function update(driver, round) {
  const response = await request('update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...driver,
      latitude: driver.latitude + Math.sin(round / 4) * 0.001,
      longitude: driver.longitude + Math.cos(round / 4) * 0.001,
    }),
  });
  await response.text();
}

async function search(batch) {
  const query = new URLSearchParams({
    latitude: String(37.7749 + (batch % 5 - 2) * 0.004),
    longitude: String(-122.4194 + (Math.floor(batch / 5) - 2) * 0.004),
    radius: '5',
  });
  const started = performance.now();
  const results = await (await request(`nearby?${query}`)).json();
  const elapsed = performance.now() - started;
  if (!Array.isArray(results) || results.length !== 10 || results.some((driver, index) =>
    !driver.driverId.startsWith(prefix) || !Number.isFinite(driver.distanceInKm) ||
    driver.distanceInKm < 0 || driver.distanceInKm > 5 ||
    (index > 0 && driver.distanceInKm < results[index - 1].distanceInKm))) {
    throw new Error('Expected 10 simulated drivers within 5 km, ordered by distance. Use a dedicated Redis database.');
  }
  return elapsed;
}

async function finishBatch(operations) {
  const results = await Promise.allSettled(operations);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

function batchDrivers(batch) {
  return drivers.slice(
    Math.floor(batch * driverCount / batchCount),
    Math.floor((batch + 1) * driverCount / batchCount),
  );
}

function latency(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => sorted[Math.ceil(p * sorted.length) - 1].toFixed(1);
  return `p50 ${percentile(0.50)} ms, p95 ${percentile(0.95)} ms, p99 ${percentile(0.99)} ms`;
}

try {
  for (let batch = 0; batch < batchCount; batch++) {
    attemptedBatches++;
    await finishBatch(batchDrivers(batch).map(driver => update(driver, 0)));
  }
  console.log(`Indexed ${driverCount} simulated drivers through the Location Service.`);
  await search(0);
  const distantResults = await (await request('nearby?latitude=34.0522&longitude=-118.2437&radius=5')).json();
  if (!Array.isArray(distantResults) || distantResults.length !== 0) {
    throw new Error('Expected no drivers near a pickup outside the simulated area.');
  }

  const started = performance.now();
  for (let round = 1; round <= rounds; round++) {
    for (let batch = 0; batch < batchCount; batch++) {
      const tick = (round - 1) * batchCount + batch;
      await sleep(Math.max(0, started + tick * 100 - performance.now()));
      const updates = batchDrivers(batch).map(async driver => {
        const updateStarted = performance.now();
        await update(driver, round);
        updateSamples.push(performance.now() - updateStarted);
        completedUpdates++;
      });
      await finishBatch([...updates, search(batch).then(elapsed => samples.push(elapsed))]);
    }
  }
  const seconds = (performance.now() - started) / 1000;
  console.log(`${completedUpdates} moving-driver updates and ${samples.length} nearby searches in ${seconds.toFixed(1)} s.`);
  console.log(`Location updates at ${(completedUpdates / seconds).toFixed(1)}/s (${latency(updateSamples)}).`);
  console.log(`Nearby searches at ${(samples.length / seconds).toFixed(1)}/s (${latency(samples)}).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  let cleanupFailures = 0;
  for (let batch = 0; batch < attemptedBatches; batch++) {
    const results = await Promise.allSettled(batchDrivers(batch).map(async ({ driverId }) => {
      const response = await request(driverId, { method: 'DELETE' });
      await response.text();
    }));
    cleanupFailures += results.filter(result => result.status === 'rejected').length;
  }
  if (cleanupFailures) {
    console.error(`Could not confirm cleanup of ${cleanupFailures} simulated IDs with prefix ${prefix}.`);
    process.exitCode = 1;
  }
}
