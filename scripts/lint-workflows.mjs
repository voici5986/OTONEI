import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Published release asset digests: https://github.com/rhysd/actionlint/releases/tag/v1.7.12
const version = '1.7.12';
const releases = {
  'win32-x64': [
    'windows_amd64.zip',
    '6e7241b51e6817ea6a047693d8e6fed13b31819c9a0dd6c5a726e1592d22f6e9',
  ],
  'win32-arm64': [
    'windows_arm64.zip',
    'cadcf7ea4efe3a68728893813643cebe1185e5b1d4be5b96245f65c9a4d5ea41',
  ],
  'linux-x64': [
    'linux_amd64.tar.gz',
    '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8',
  ],
  'linux-arm64': [
    'linux_arm64.tar.gz',
    '325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6',
  ],
  'darwin-x64': [
    'darwin_amd64.tar.gz',
    '5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644',
  ],
  'darwin-arm64': [
    'darwin_arm64.tar.gz',
    'aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f',
  ],
};
const platform = `${process.platform}-${process.arch}`;
const release = releases[platform];
if (!release) throw new Error(`Unsupported actionlint platform: ${platform}`);

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(projectRoot, '.cache', 'actionlint', version, platform);
const archive = path.join(directory, `actionlint_${version}_${release[0]}`);
await mkdir(directory, { recursive: true });
let bytes;
try {
  bytes = await readFile(archive);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const response = await fetch(
    `https://github.com/rhysd/actionlint/releases/download/v${version}/${path.basename(archive)}`,
    { signal: AbortSignal.timeout(60000) }
  );
  if (!response.ok) throw new Error(`actionlint download failed: HTTP ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
}
if (createHash('sha256').update(bytes).digest('hex') !== release[1]) {
  throw new Error(`actionlint archive checksum mismatch: ${archive}`);
}
await writeFile(archive, bytes);

const binary = process.platform === 'win32' ? 'actionlint.exe' : 'actionlint';
const extract = spawnSync('tar', ['-xf', archive, '-C', directory, binary], { stdio: 'inherit' });
if (extract.error) throw extract.error;
if (extract.status !== 0) throw new Error(`actionlint extraction failed: ${extract.status}`);

// Keep checks identical on Windows and Linux; shellcheck/pyflakes are separate optional tools.
const result = spawnSync(path.join(directory, binary), ['-color', '-shellcheck=', '-pyflakes='], {
  cwd: projectRoot,
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
