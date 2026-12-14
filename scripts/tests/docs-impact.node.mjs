import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkImpact } from '../check-docs-impact.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'otonei-doc-impact-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const write = (file, value) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value));
  };
  git('init', '-b', 'main');
  git('config', 'user.name', 'Documentation tests');
  git('config', 'user.email', 'docs@example.invalid');
  git('config', 'core.autocrlf', 'false');
  const map = {
    version: 1,
    fallbackDoc: 'docs/maintenance.md',
    groups: [
      { id: 'source', sources: ['src/**'], docs: ['docs/source.md'] },
      { id: 'policy', sources: ['docs/documentation-map.json'], docs: ['docs/maintenance.md'] },
    ],
  };
  write('docs/documentation-map.json', map);
  write('docs/change-review.json', { version: 1, unchanged: {} });
  write('docs/source.md', 'Source guide\n');
  write('docs/maintenance.md', 'Maintenance\n');
  write('docs/unrelated.md', 'Unrelated\n');
  write('src/code.js', 'export const value = 1;\n');
  git('add', '.');
  git('commit', '-m', 'baseline');
  const baseline = git('rev-parse', 'HEAD');
  const check = (...args) => checkImpact(root, args);
  const commit = () => {
    git('add', '.');
    git('commit', '-m', 'change');
    return git('rev-parse', 'HEAD');
  };
  const exception = () => {
    const fingerprint = check().reports.find((group) => group.id === 'source').fingerprint;
    write('docs/change-review.json', {
      version: 1,
      unchanged: {
        source: {
          fingerprint,
          reason: 'Internal implementation only; the documented contract remains accurate.',
        },
      },
    });
    return fingerprint;
  };
  return { root, git, write, check, map, baseline, commit, exception };
}

const workspace = `packages:
  - 'apps/*'
allowBuilds:
  esbuild: false
ignoredBuiltDependencies:
  - esbuild
minimumReleaseAgeExclude:
  - vite@1.0.0
overrides:
  'glob@>=14>minimatch': '11.0.9'
  'firebase-tools>tar': '8.1.7'
`;
const workflowFile = '.github/workflows/ci.yml';
const pin = `actions/checkout@${'a'.repeat(40)}`;
const revision = `actions/checkout@${'b'.repeat(40)}`;
const workflow = `name: CI
on:
  push:
    tags:
      - 'v*'
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: ${pin} # v1.0.0
        with:
          persist-credentials: false
      - name: Verify
        run: node scripts/verify.mjs
        env:
          MODE: test
`;

function releaseFixture(t) {
  const f = fixture(t);
  f.map.groups.push({
    id: 'tooling-tests',
    sources: [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'scripts/**',
      '.github/workflows/**',
    ],
    docs: ['docs/maintenance.md'],
    versionOnlyChangelog: 'CHANGELOG.md',
  });
  f.write('docs/documentation-map.json', f.map);
  f.package = {
    name: 'fixture',
    version: '1.2.3',
    scripts: { test: 'node --test' },
    dependencies: { example: '^1.0.0' },
    devDependencies: { tool: '~3.3.0' },
  };
  f.write('package.json', f.package);
  f.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\nimporters: {}\n");
  f.write('pnpm-workspace.yaml', workspace);
  f.write(workflowFile, workflow);
  f.write('CHANGELOG.md', '# Changelog\n');
  f.baseline = f.commit();
  return f;
}

test('automatic release version and changelog commit has corresponding documentation', (t) => {
  const f = releaseFixture(t);
  f.write('package.json', { ...f.package, version: '1.3.0' });
  f.write('CHANGELOG.md', '# Changelog\n\n## 1.3.0\nRelease notes\n');
  assert.deepEqual(f.check().problems, []);
  f.git('add', 'package.json', 'CHANGELOG.md');
  assert.deepEqual(f.check('--staged').problems, []);
  const head = f.commit();
  assert.deepEqual(f.check('--base', f.baseline, '--head', head).problems, []);
  f.write('event.json', { ref: 'refs/heads/main', before: f.baseline, after: head });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
  f.write('event.json', { pull_request: { base: { sha: f.baseline }, head: { sha: head } } });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
});

test('release metadata requires a modified present changelog in the selected snapshot', (t) => {
  const f = releaseFixture(t);
  f.write('package.json', { ...f.package, version: '1.3.0' });
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  f.git('add', 'package.json');
  f.write('CHANGELOG.md', 'Release notes');
  assert.deepEqual(f.check().problems, []);
  assert.match(f.check('--staged').problems.join('\n'), /tooling-tests/);
  f.git('add', 'CHANGELOG.md');
  assert.deepEqual(f.check('--staged').problems, []);
  rmSync(path.join(f.root, 'CHANGELOG.md'));
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  f.git('add', 'CHANGELOG.md');
  assert.match(f.check('--staged').problems.join('\n'), /tooling-tests/);
  const head = f.commit();
  assert.match(f.check('--base', f.baseline, '--head', head).problems.join('\n'), /tooling-tests/);
});

test('a release that creates the changelog documents itself', (t) => {
  const f = releaseFixture(t);
  rmSync(path.join(f.root, 'CHANGELOG.md'));
  f.commit();
  f.write('package.json', { ...f.package, version: '1.3.0' });
  f.write('CHANGELOG.md', '# Changelog\n\n## 1.3.0\nRelease notes\n');
  assert.deepEqual(f.check().problems, []);
  f.git('add', 'package.json', 'CHANGELOG.md');
  assert.deepEqual(f.check('--staged').problems, []);
});

test('changelog mode changes do not document a version release', (t) => {
  const f = releaseFixture(t);
  f.write('package.json', { ...f.package, version: '1.3.0' });
  f.git('add', 'package.json');
  f.git('update-index', '--chmod=+x', 'CHANGELOG.md');
  assert.match(f.check('--staged').problems.join('\n'), /tooling-tests/);
});

test('changelog cannot excuse dependencies, scripts, engines, or other package content', (t) => {
  const f = releaseFixture(t);
  f.write('CHANGELOG.md', 'Release notes');
  for (const extra of [
    { dependencies: { example: '^2.0.0' } },
    { scripts: { test: 'echo skipped' } },
    { engines: { node: '>=99' } },
    { name: 'changed-name' },
    { private: true },
  ]) {
    f.write('package.json', { ...f.package, version: '1.3.0', ...extra });
    assert.match(f.check().problems.join('\n'), /tooling-tests/);
  }
  f.git('add', '.');
  assert.match(f.check('--staged').problems.join('\n'), /tooling-tests/);
  const head = f.commit();
  f.write('event.json', { ref: 'refs/heads/main', before: f.baseline, after: head });
  assert.match(f.check('--event', 'event.json').problems.join('\n'), /tooling-tests/);
});

test('release changelog does not excuse other sources in the same or another group', (t) => {
  const f = releaseFixture(t);
  f.write('package.json', { ...f.package, version: '1.3.0' });
  f.write('CHANGELOG.md', 'Release notes');
  f.write('scripts/tool.mjs', 'changed tool');
  f.write('src/code.js', 'changed behavior');
  f.map.groups[0].sources.push('additional/**');
  f.write('docs/documentation-map.json', f.map);
  const result = f.check();
  assert.match(result.problems.join('\n'), /tooling-tests/);
  assert.match(result.problems.join('\n'), /source:/);
  assert.match(result.problems.join('\n'), /policy:/);
  f.write('docs/maintenance.md', 'Tool changes');
  assert.match(f.check().problems.join('\n'), /source:/);
  f.write('docs/source.md', 'Behavior changes');
  assert.deepEqual(f.check().problems, []);
});

test('release versions must advance strict SemVer without build metadata', (t) => {
  const f = releaseFixture(t);
  f.write('CHANGELOG.md', 'Release notes');
  for (const version of [
    '1.2.2',
    '1.2.3-rc.1',
    '01.3.0',
    '1.03.0',
    '1.3.00',
    'v1.3.0',
    '1.3',
    '1.3.0+',
    '1.3.0+build',
    '1.3.0-alpha.01',
    '1.3.0-',
    '1.3.0\n',
    ' 1.3.0',
    2,
    null,
  ]) {
    f.write('package.json', JSON.stringify({ ...f.package, version }, null, 2));
    assert.match(f.check().problems.join('\n'), /tooling-tests/, String(version));
  }
  for (const version of ['1.2.4', '1.3.0-alpha.1', '2.0.0']) {
    f.write('package.json', JSON.stringify({ ...f.package, version }, null, 2));
    assert.deepEqual(f.check().problems, [], version);
  }
});

test('release prerelease precedence follows numeric, lexical, and stable SemVer ordering', (t) => {
  const f = releaseFixture(t);
  f.package.version = '1.3.0-alpha.9';
  f.write('package.json', f.package);
  f.commit();
  f.write('CHANGELOG.md', 'Release notes');
  for (const version of ['1.3.0-alpha.10', '1.3.0-alpha.9.1', '1.3.0-beta', '1.3.0']) {
    f.write('package.json', JSON.stringify({ ...f.package, version }, null, 2));
    assert.deepEqual(f.check().problems, [], version);
  }
  for (const version of ['1.3.0-alpha.8', '1.3.0-alpha', '1.3.0-9']) {
    f.write('package.json', JSON.stringify({ ...f.package, version }, null, 2));
    assert.match(f.check().problems.join('\n'), /tooling-tests/, version);
  }
});

test('invalid or missing prior package versions and malformed JSON never qualify', (t) => {
  const f = releaseFixture(t);
  for (const before of [
    { ...f.package, version: 'invalid' },
    { ...f.package, version: '1.2.3+build' },
    { name: 'fixture' },
    [],
  ]) {
    f.write('package.json', before);
    f.write('CHANGELOG.md', '# Changelog\n');
    f.commit();
    f.write('package.json', { ...f.package, version: '1.3.0' });
    f.write('CHANGELOG.md', 'Release notes');
    assert.match(f.check().problems.join('\n'), /tooling-tests/);
  }
  f.write('package.json', '{invalid');
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
});

test('routine upgrades use the selected worktree, index, PR and push snapshots', (t) => {
  const f = releaseFixture(t);
  f.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\nimporters: { changed: true }\n");
  assert.deepEqual(f.check().reports, []);
  f.write('package.json', {
    ...f.package,
    dependencies: { example: '^2.0.0' },
    devDependencies: { tool: '~3.4.0' },
  });
  f.write('pnpm-workspace.yaml', workspace.replace('11.0.9', '11.0.13').replace('8.1.7', '8.1.8'));
  f.write(workflowFile, workflow.replace(pin, revision));

  assert.deepEqual(f.check().problems, []);
  f.git('add', '.');
  f.write('package.json', { ...f.package, scripts: { test: 'node run.mjs' } });
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  assert.deepEqual(f.check('--staged').problems, []);
  f.git('commit', '-m', 'routine maintenance');
  const head = f.git('rev-parse', 'HEAD');
  assert.deepEqual(f.check('--base', f.baseline, '--head', head).problems, []);
  f.write('event.json', { pull_request: { base: { sha: f.baseline }, head: { sha: head } } });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
  f.write('event.json', { ref: 'refs/heads/main', before: f.baseline, after: head });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
  f.git('add', 'package.json');
  f.git('commit', '-m', 'change the test command');
  const mixed = f.git('rev-parse', 'HEAD');
  f.write('event.json', { pull_request: { base: { sha: f.baseline }, head: { sha: mixed } } });
  assert.match(f.check('--event', 'event.json').problems.join('\n'), /tooling-tests/);
  f.write('event.json', { ref: 'refs/heads/main', before: head, after: mixed });
  assert.match(f.check('--event', 'event.json').problems.join('\n'), /tooling-tests/);
});

test('package JSON formatting-only changes bypass docs without changing semantic release behavior', (t) => {
  const f = releaseFixture(t);
  f.write('package.json', JSON.stringify(f.package, null, 4));
  assert.deepEqual(f.check().problems, []);
  f.git('add', 'package.json');
  assert.deepEqual(f.check('--staged').problems, []);
  const head = f.commit();
  assert.deepEqual(f.check('--base', f.baseline, '--head', head).problems, []);
});

test('lockfile metadata, settings, and overrides changes are intentionally exempt', (t) => {
  const f = releaseFixture(t);
  const cases = [
    [
      "lockfileVersion: '9.0'\nimporters: {}\n# baseline\n",
      "lockfileVersion: '10.0'\nimporters: {}\n# baseline\n",
    ],
    [
      "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n# baseline\n",
      "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: false\n# baseline\n",
    ],
    [
      "lockfileVersion: '9.0'\noverrides:\n  vite: 8.4.2\n# baseline\n",
      "lockfileVersion: '9.0'\noverrides:\n  vite: 8.4.3\n# baseline\n",
    ],
  ];
  for (const [before, after] of cases) {
    f.write('pnpm-lock.yaml', before);
    f.commit();
    f.write('pnpm-lock.yaml', after);
    assert.deepEqual(f.check().reports, []);
  }
});

test('adding, removing, moving, sourcing, or downgrading a dependency stays gated', (t) => {
  const f = releaseFixture(t);
  const changes = [
    { dependencies: { ...f.package.dependencies, added: '^1.0.0' } },
    { dependencies: {} },
    { dependencies: {}, devDependencies: { ...f.package.devDependencies, example: '^1.0.0' } },
    { dependencies: { example: 'npm:example@^2.0.0' } },
    { dependencies: { example: 'git+https://example.invalid/repo.git' } },
    { dependencies: { example: '^0.9.0' } },
    { dependencies: { example: '2.0.0' } },
    { dependencies: { example: '^2.0.0-rc.1' } },
    { dependencies: { example: ['^1.0.1'] } },
    { dependencies: { example: '^2.0.0' }, engines: { node: '>=30' } },
    { packageManager: 'pnpm@12.0.0' },
  ];
  for (const change of changes) {
    f.write('package.json', { ...f.package, ...change });
    assert.match(f.check().problems.join('\n'), /tooling-tests/);
  }
  f.write(
    'package.json',
    JSON.stringify(f.package).replace('"^1.0.0"', '"^1.0.0","example":"^1.0.1"')
  );
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
});

test('lockfile creation, deletion, mode changes and binary data remain gated', (t) => {
  const f = releaseFixture(t);
  f.git('config', 'core.filemode', 'false');
  f.git('update-index', '--chmod=+x', 'pnpm-lock.yaml');
  assert.match(f.check('--staged').problems.join('\n'), /tooling-tests/);
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  f.git('reset', '-q', 'HEAD', '--', 'pnpm-lock.yaml');
  f.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n\0");
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  rmSync(path.join(f.root, 'pnpm-lock.yaml'));
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
  f.commit();
  f.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
  assert.match(f.check().problems.join('\n'), /tooling-tests/);
});

test('workspace override additions, removals, and security configuration remain gated', (t) => {
  const f = releaseFixture(t);
  const original = workspace.replace('11.0.9', '11.0.13');
  for (const value of [
    original + "  extra: '2.0.0'\n",
    original.replace("  'firebase-tools>tar': '8.1.7'\n", ''),
    original.replace('glob@>=14>', 'glob@>=15>'),
    original.replace('8.1.7', '8.1.6'),
    'minimumReleaseAge: 1440\n' + original,
    original.replace('  esbuild: false', '  esbuild: true'),
    original.replace('  - esbuild', '  - protobufjs'),
    original.replace('  - vite@1.0.0', '  - vite@1.1.0'),
  ]) {
    f.write('pnpm-workspace.yaml', value);
    assert.match(f.check().problems.join('\n'), /tooling-tests/);
  }
});

test('workflow revision updates allow quoted branch filters but reject config and command edits', (t) => {
  const f = releaseFixture(t);
  const shaUpdate = workflow.replace(pin, revision).replace('# v1.0.0', '# v2.0.0');
  f.write(workflowFile, shaUpdate);
  assert.deepEqual(f.check().problems, []);
  for (const mixed of [
    shaUpdate.replace('contents: read', 'contents: write'),
    shaUpdate.replace('persist-credentials: false', 'persist-credentials: true'),
    shaUpdate.replace('run: node scripts/verify.mjs', 'run: echo changed'),
    shaUpdate.replace("      - 'v*'", "      - 'release'"),
    shaUpdate.replace('          MODE: test', '          MODE: production'),
    workflow.replace('# v1.0.0', '# v2.0.0'),
    shaUpdate.replace('actions/checkout', 'actions/setup-node'),
    shaUpdate.replace(revision, 'actions/checkout@v2'),
    shaUpdate.replace(revision, revision.slice(0, -1)),
  ]) {
    f.write(workflowFile, mixed);
    assert.match(f.check().problems.join('\n'), /tooling-tests/);
  }
});

test('local paths, duplicate keys and YAML text are never treated as revisions', (t) => {
  const f = releaseFixture(t);
  const examples = {
    'pnpm-workspace.yaml': workspace + "  'firebase-tools>tar': '8.1.7'\n",
    '.github/workflows/local.yaml': workflow.replace('actions/checkout', './.github/actions/build'),
    '.github/workflows/duplicate.yml': workflow.replace(
      `- uses: ${pin}`,
      `- uses: ${pin}\n        uses: ${pin}`
    ),
    '.github/workflows/command.yml': workflow.replace(
      'run: node scripts/verify.mjs',
      `run: |\n          uses: ${pin}`
    ),
    '.github/workflows/input.yml': workflow.replace('persist-credentials: false', `uses: ${pin}`),
  };
  for (const [file, value] of Object.entries(examples)) f.write(file, value);
  f.commit();
  for (const [file, value] of Object.entries(examples)) {
    f.write(file, value.replace('8.1.7', '8.1.8').replaceAll('a'.repeat(40), 'b'.repeat(40)));
  }
  assert.deepEqual(
    f.check().reports[0].sources.map((source) => source.path),
    Object.keys(examples).sort()
  );
});

test('ordinary upgrades do not affect another tooling source fingerprint or business obligations', (t) => {
  const f = releaseFixture(t);
  f.write('scripts/maintenance.mjs', 'changed tool behavior');
  const [tool] = f.check().reports;
  f.write('package.json', { ...f.package, dependencies: { example: '^2.0.0' } });
  f.write('src/code.js', 'business behavior changed');
  const mixed = f.check();
  assert.deepEqual(
    mixed.reports.find((report) => report.id === 'tooling-tests'),
    tool
  );
  assert.match(mixed.problems.join('\n'), /source:/);
});

test('maintenance exemptions preserve ownership in either version of the map', (t) => {
  const f = releaseFixture(t);
  for (const [sources, version] of [
    [['src/**', 'package.json'], '^2.0.0'],
    [['src/**'], '^2.1.0'],
  ]) {
    f.map.groups[0].sources = sources;
    f.write('docs/documentation-map.json', f.map);
    f.write('package.json', { ...f.package, dependencies: { example: version } });
    const result = f.check();
    assert.deepEqual(
      result.reports.map((report) => report.id),
      ['policy', 'source']
    );
    assert.equal(result.reports[1].sources[0].path, 'package.json');
    assert.match(result.problems.join('\n'), /source:/);
    f.commit();
  }
});

test('configured release changelog is required even without source changes', (t) => {
  const f = releaseFixture(t);
  rmSync(path.join(f.root, 'CHANGELOG.md'));
  assert.match(
    f.check().problems.join('\n'),
    /Required authoritative document missing from this snapshot: CHANGELOG\.md/
  );
});

test('requires relevant docs; docs-only edits pass', (t) => {
  const f = fixture(t);
  f.write('docs/unrelated.md', 'Changed unrelated\n');
  assert.deepEqual(f.check().problems, []);
  f.write('src/code.js', 'changed');
  assert.match(f.check().problems.join('\n'), /source: update/);
  f.write('docs/source.md', 'Changed source guide');
  assert.deepEqual(f.check().problems, []);
});

test('exceptions bind before and after bytes and expire after another edit', (t) => {
  const f = fixture(t);
  f.write('src/code.js', 'second');
  const fingerprint = f.exception();
  assert.deepEqual(f.check().problems, []);
  f.write('src/code.js', 'third');
  assert.notEqual(f.check().reports[0].fingerprint, fingerprint);
  assert.ok(f.check().problems.length);
  f.write('src/code.js', 'second');
  f.commit();
  f.write('src/code.js', 'third');
  const second = f.git('rev-parse', 'HEAD');
  const third = f.commit();
  const fromSecond = f.check('--base', second, '--head', third).reports[0];
  const fromFirst = f.check('--base', f.baseline, '--head', third).reports[0];
  assert.equal(fromSecond.sources[0].after, fromFirst.sources[0].after);
  assert.notEqual(fromSecond.fingerprint, fromFirst.fingerprint);
});

test('staged source cannot use unstaged guide or exception', (t) => {
  const f = fixture(t);
  f.write('src/code.js', 'changed');
  f.git('add', 'src/code.js');
  f.write('docs/source.md', 'unstaged guide');
  f.exception();
  assert.ok(f.check('--staged').problems.length);
  f.git('add', 'docs/change-review.json');
  assert.deepEqual(f.check('--staged').problems, []);
  f.write('src/code.js', 'unstaged extra change');
  assert.deepEqual(f.check('--staged').problems, []);
  assert.deepEqual(f.check().problems, []); // The worktree guide covers its own newer bytes.
});

test('staged snapshot points out a required document that is only in the worktree', (t) => {
  const f = fixture(t);
  rmSync(path.join(f.root, 'docs/source.md'));
  f.git('add', 'docs/source.md');
  f.write('docs/source.md', 'Source guide\n');
  assert.match(f.check('--staged').problems.join('\n'), /present in the worktree but not staged/);
});

test('staged map and guide are read from index even when worktree differs', (t) => {
  const f = fixture(t);
  f.write('src/code.js', 'changed');
  f.write('docs/source.md', 'staged guide');
  f.git('add', '.');
  f.write('docs/documentation-map.json', '{invalid');
  f.write('docs/source.md', 'Source guide\n');
  assert.deepEqual(f.check('--staged').problems, []);
  assert.throws(() => f.check(), /Invalid JSON/);
});

test('deletions and Unicode paths are included, and deleted docs never satisfy', (t) => {
  const f = fixture(t);
  f.write('src/音乐 player.js', 'new');
  rmSync(path.join(f.root, 'src/code.js'));
  rmSync(path.join(f.root, 'docs/source.md'));
  const result = f.check();
  const sources = result.reports[0].sources;
  assert.ok(
    sources.some((source) => source.path === 'src/音乐 player.js' && source.status === 'A')
  );
  assert.ok(
    sources.some(
      (source) => source.path === 'src/code.js' && source.status === 'D' && source.after === null
    )
  );
  assert.match(result.problems.join('\n'), /Required authoritative document missing/);
  assert.match(result.problems.join('\n'), /source: update/);
});

test('invalid options, missing base, map, and malformed reviews fail closed', (t) => {
  const f = fixture(t);
  assert.throws(
    () => f.check('--base', 'does-not-exist', '--head', 'HEAD'),
    /Git rev-parse failed/
  );
  assert.throws(() => f.check('--head', 'HEAD'), /together/);
  assert.throws(() => f.check('--oops'), /Unknown option/);
  assert.throws(() => f.check('--report'), /Unknown option/);
  assert.throws(
    () => f.check('--base', 'HEAD', '--head', 'HEAD', '--staged'),
    /cannot be combined/
  );
  f.write('docs/change-review.json', {
    version: 1,
    unchanged: { source: { fingerprint: 'x', reason: 'vague' } },
  });
  assert.throws(() => f.check(), /Invalid no-change/);
  rmSync(path.join(f.root, 'docs/documentation-map.json'));
  assert.throws(() => f.check(), /Required evidence missing/);
});

test('removing or redirecting ownership cannot hide old rule impact', (t) => {
  const f = fixture(t);
  f.map.groups[0].sources = ['other/**'];
  f.map.groups[0].docs = ['docs/unrelated.md'];
  f.write('docs/documentation-map.json', f.map);
  f.write('src/code.js', 'changed');
  f.write('docs/unrelated.md', 'changed');
  f.write('docs/maintenance.md', 'changed');
  assert.match(f.check().problems.join('\n'), /source: update/);
  f.write('docs/source.md', 'changed source guide');
  assert.deepEqual(f.check().problems, []);
});

test('PR event uses merge-base; push event uses exact before and after', (t) => {
  const f = fixture(t);
  f.git('checkout', '-b', 'feature');
  f.write('docs/unrelated.md', 'feature guide');
  const feature = f.commit();
  f.git('checkout', 'main');
  f.write('src/code.js', 'main-only code');
  const main = f.commit();
  f.write('event.json', { pull_request: { base: { sha: main }, head: { sha: feature } } });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
  f.write('event.json', { ref: 'refs/heads/main', before: f.baseline, after: main });
  assert.match(f.check('--event', 'event.json').problems.join('\n'), /source: update/);
  f.write('event.json', { ref: 'refs/heads/feature', before: '0'.repeat(40), after: feature });
  assert.deepEqual(f.check('--event', 'event.json').problems, []);
  f.write('event.json', { before: 'bad', after: main });
  assert.throws(() => f.check('--event', 'event.json'), /branch push/);
});

test('policy introduction works with target map and unknown files require fallback docs', (t) => {
  const f = fixture(t);
  const map = readFileSync(path.join(f.root, 'docs/documentation-map.json'));
  f.git('rm', 'docs/documentation-map.json');
  f.git('commit', '-m', 'legacy baseline');
  f.write('docs/documentation-map.json', map.toString());
  f.write('unknown.config', 'setting');
  assert.match(f.check().problems.join('\n'), /fallback: update/);
  f.write('docs/maintenance.md', 'new policy and config');
  assert.deepEqual(f.check().problems, []);
});

test('committed ranges ignore unstaged docs and exceptions', (t) => {
  const f = fixture(t);
  f.write('src/code.js', 'changed');
  const head = f.commit();
  f.write('docs/source.md', 'worktree documentation');
  const fingerprint = f.check('--base', f.baseline, '--head', head).reports[0].fingerprint;
  f.write('docs/change-review.json', {
    version: 1,
    unchanged: {
      source: {
        fingerprint,
        reason: 'Worktree exception must not satisfy the already committed range.',
      },
    },
  });
  assert.match(f.check('--base', f.baseline, '--head', head).problems.join('\n'), /source: update/);
});

test('missing required documents fail even without source changes', (t) => {
  const f = fixture(t);
  rmSync(path.join(f.root, 'docs/source.md'));
  assert.match(f.check().problems.join('\n'), /Required authoritative document missing/);
});

test('unmerged index state fails closed', (t) => {
  const f = fixture(t);
  f.git('checkout', '-b', 'conflict');
  f.write('src/code.js', 'branch');
  f.commit();
  f.git('checkout', 'main');
  f.write('src/code.js', 'main');
  f.commit();
  assert.throws(() => f.git('merge', 'conflict'));
  assert.throws(() => f.check(), /unmerged index/);
});

test('Git normalization preserves exceptions from worktree through index and commits', (t) => {
  const f = fixture(t);
  f.git('config', 'core.autocrlf', 'true');
  f.write('.gitattributes', readFileSync(new URL('../../.gitattributes', import.meta.url), 'utf8'));
  const binary = path.join(f.root, 'src/image.png');
  writeFileSync(binary, Buffer.from('image\r\n1'));
  const base = f.commit();
  f.write('src/code.js', 'export const value = 2;\r\n');
  writeFileSync(binary, Buffer.from('image\r\n2'));
  const fingerprint = f.exception();
  assert.deepEqual(f.check().problems, []);
  f.git('add', '.');
  const staged = f.check('--staged');
  assert.deepEqual(staged.problems, []);
  assert.equal(staged.reports[0].fingerprint, fingerprint);
  f.write('src/code.js', 'export const value = 3;\r\n');
  assert.ok(f.check().problems.length);
  f.write('src/code.js', 'export const value = 2;\r\n');
  assert.deepEqual(f.check().problems, []);
  const head = f.commit();
  const committed = f.check('--base', base, '--head', head);
  assert.deepEqual(committed.problems, []);
  assert.equal(committed.reports[0].fingerprint, fingerprint);

  // A binary CRLF byte sequence is significant even though text is normalized.
  writeFileSync(binary, Buffer.from('image\n2'));
  const binaryAfter = f
    .check()
    .reports[0].sources.find((source) => source.path === 'src/image.png').after;
  const previousBinary = committed.reports[0].sources.find(
    (source) => source.path === 'src/image.png'
  ).after;
  assert.notEqual(binaryAfter, previousBinary);
  assert.ok(f.check().problems.length);
});

test('unstaged attributes cannot alter an index fingerprint or its exception', (t) => {
  const f = fixture(t);
  f.write('.gitattributes', '*.js -text\n');
  f.commit();
  f.write('src/code.js', 'export const value = 2;\r\n');
  const fingerprint = f.exception();
  f.git('add', 'src/code.js', 'docs/change-review.json');
  const staged = f.check('--staged');
  assert.deepEqual(staged.problems, []);
  assert.equal(staged.reports[0].fingerprint, fingerprint);

  // If index/baseline blobs were passed through --path, these unstaged rules
  // would clean the index's significant CRLF bytes and invalidate its receipt.
  f.write('.gitattributes', '*.js text eol=lf\n');
  assert.deepEqual(f.check('--staged'), staged);
  const worktree = f.check().reports.find((group) => group.id === 'source');
  assert.notEqual(worktree.fingerprint, fingerprint);
});
