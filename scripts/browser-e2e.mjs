import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteEntry = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const playwrightEntry = path.join(projectRoot, 'node_modules', '@playwright', 'test', 'cli.js');
const testEnv = {
  VITE_API_BASE: '/api-v1/api.php',
  REACT_APP_API_BASE: '',
  ...Object.fromEntries(
    [
      'API_KEY',
      'AUTH_DOMAIN',
      'PROJECT_ID',
      'STORAGE_BUCKET',
      'MESSAGING_SENDER_ID',
      'APP_ID',
      'MEASUREMENT_ID',
    ].flatMap((key) => [
      [`VITE_FIREBASE_${key}`, ''],
      [`REACT_APP_FIREBASE_${key}`, ''],
    ])
  ),
};

// Every invocation owns a fresh deterministic build; reuse is confined to this process.
export async function runBrowserE2e(suites) {
  let activeChild;
  let interruptedSignal;
  const forwardSignal = (signal) => {
    interruptedSignal ??= signal;
    activeChild?.kill(signal);
  };
  const signals = ['SIGINT', 'SIGTERM'];
  for (const signal of signals) process.on(signal, forwardSignal);

  const run = (args, env = {}) =>
    new Promise((resolve, reject) => {
      activeChild = spawn(process.execPath, args, {
        stdio: 'inherit',
        env: { ...process.env, ...testEnv, ...env },
        cwd: projectRoot,
      });
      activeChild.on('error', reject);
      activeChild.on('close', (code, signal) => {
        activeChild = undefined;
        resolve({ code: code ?? 1, signal: interruptedSignal ?? signal });
      });
    });

  let result;
  try {
    // Vite replaces environment variables at build time, so isolate both build and server.
    result = await run([viteEntry, 'build']);
    for (const suite of suites) {
      if (result.code !== 0 || result.signal) break;
      result = await run([playwrightEntry, 'test', '--config=playwright.config.mjs'], {
        PLAYWRIGHT_PWA: suite === 'pwa' ? '1' : '0',
      });
    }
  } finally {
    for (const signal of signals) process.off(signal, forwardSignal);
  }

  if (result.signal) process.kill(process.pid, result.signal);
  else process.exitCode = result.code;
}
