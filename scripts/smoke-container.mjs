import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';

const image = process.argv[2] || process.env.OTONEI_SMOKE_IMAGE;
if (!image) throw new Error('Provide the local image: node scripts/smoke-container.mjs IMAGE');

const docker = (...args) => {
  const result = spawnSync('docker', args, { encoding: 'utf8', timeout: 60000 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`docker ${args[0]} failed (${result.status}): ${result.stderr}`);
  }
  return result.stdout.trim();
};

let container;
try {
  container = docker('run', '--detach', '--publish', '127.0.0.1::80', image);
  docker('exec', container, 'nginx', '-t');
  const [details] = JSON.parse(docker('inspect', container));
  const port = details.NetworkSettings.Ports['80/tcp'][0].HostPort;
  const baseURL = `http://127.0.0.1:${port}`;
  let response;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      response = await fetch(baseURL, { signal: AbortSignal.timeout(2000) });
      break;
    } catch (error) {
      if (attempt === 29) throw error;
      await setTimeout(1000);
    }
  }
  assert.equal(response.status, 200, 'Homepage must return HTTP 200');
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  assert.match(response.headers.get('cache-control') || '', /no-cache/);
  assert.ok(response.headers.get('content-security-policy'), 'Homepage must include CSP');
  const html = await response.text();
  assert.match(html, /id=["']root["']/, 'Homepage must contain the React root');
  const assetPath = html.match(/<script[^>]+src=["']([^"']+)["']/)?.[1];
  assert.ok(assetPath?.startsWith('/assets/'), 'Homepage must reference its built JavaScript');
  const asset = await fetch(`${baseURL}${assetPath}`, { signal: AbortSignal.timeout(10000) });
  assert.equal(asset.status, 200, 'Built JavaScript must be served');
  assert.match(asset.headers.get('cache-control') || '', /immutable/);
  assert.ok(asset.headers.get('content-security-policy'), 'Asset responses must include CSP');
  await asset.arrayBuffer();
  const route = await fetch(`${baseURL}/ci-smoke-route`, { signal: AbortSignal.timeout(10000) });
  assert.equal(route.status, 200, 'Client routes must fall back to the application shell');
  assert.match(await route.text(), /id=["']root["']/);
  const unsupportedAPI = await fetch(`${baseURL}/api-v1/ci-smoke-unsupported`, {
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(unsupportedAPI.status, 404, 'Unsupported API paths must stay outside SPA fallback');
  assert.equal((await unsupportedAPI.json()).error, 'Not Found');
  console.log(
    'Container smoke OK: Nginx configuration, homepage, assets, headers, SPA and API fallback'
  );
} catch (error) {
  if (container) {
    const logs = spawnSync('docker', ['logs', container], { encoding: 'utf8', timeout: 10000 });
    console.error(logs.stdout, logs.stderr);
  }
  throw error;
} finally {
  if (container) docker('rm', '--force', container);
}
