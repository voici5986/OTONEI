import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const oxlint = path.join(repository, 'node_modules/oxlint/bin/oxlint');
const leaf = 'export const value = 1;\n';
const syntaxes = {
  import: (specifier) => `import '${specifier}';\n`,
  reexport: (specifier) => `export { value } from '${specifier}';\n`,
  dynamic: (specifier) => `export const load = () => import('${specifier}');\n`,
};

async function lint(t, files) {
  const temporaryDirectory = path.resolve(os.tmpdir());
  const root = await mkdtemp(path.join(temporaryDirectory, 'otonei-architecture-'));
  t.after(async () => {
    // Delete only the uniquely created direct child of the OS temporary directory.
    assert.equal(path.dirname(root), temporaryDirectory);
    assert.ok(path.basename(root).startsWith('otonei-architecture-'));
    await rm(root, { recursive: true, force: true });
  });
  await copyFile(path.join(repository, '.oxlintrc.json'), path.join(root, '.oxlintrc.json'));
  for (const [name, content] of Object.entries({
    'tsconfig.json': JSON.stringify({
      compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] }, allowJs: true },
      include: ['src/**/*'],
    }),
    ...files,
  })) {
    const destination = path.join(root, name);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  const result = spawnSync(
    process.execPath,
    [
      oxlint,
      '--config',
      '.oxlintrc.json',
      '--tsconfig',
      'tsconfig.json',
      '--format',
      'json',
      'src',
    ],
    { cwd: root, encoding: 'utf8', timeout: 30_000, windowsHide: true }
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  assert.ok(result.status === 0 || result.status === 1, result.stderr || result.stdout);
  assert.match(
    result.stdout,
    /^\s*\{/,
    `Oxlint did not return a JSON report (exit ${result.status}).\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
  );
  const report = JSON.parse(result.stdout);
  return { status: result.status, diagnostics: report.diagnostics };
}

function targetFile(specifier, importer) {
  const resolved = specifier.startsWith('@/')
    ? `src/${specifier.slice(2)}`
    : path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  return /\.[cm]?[jt]sx?$/.test(resolved) ? resolved : `${resolved}.ts`;
}

async function restrictedCases(t, cases) {
  const files = {};
  for (const { importer, specifier, syntax = 'import' } of cases) {
    files[targetFile(specifier, importer)] = leaf;
    files[importer] = syntaxes[syntax](specifier);
  }
  const result = await lint(t, files);
  assert.equal(result.status, 1);
  assert.equal(
    result.diagnostics.length,
    cases.length,
    JSON.stringify(result.diagnostics, null, 2)
  );
  for (const { importer, specifier } of cases) {
    const diagnostics = result.diagnostics.filter(
      (diagnostic) => diagnostic.filename.replaceAll('\\', '/') === importer
    );
    assert.equal(diagnostics.length, 1, `${importer}: ${specifier}`);
    assert.match(diagnostics[0].code, /no-restricted-imports/);
  }
}

test('allows downward dependencies, noncycling hooks/contexts and local barrels', async (t) => {
  const result = await lint(t, {
    'src/pages/page.ts': "import '@/components/widget';\n",
    'src/components/widget.ts': "import '@/hooks/useWidget';\n",
    'src/hooks/useWidget.ts': "import '@/contexts/shared';\nimport '../services/data';\n",
    'src/contexts/shared.ts': "import '@/hooks/helper';\n",
    'src/hooks/helper.ts': leaf,
    'src/services/data.ts': "import '../utils/helper';\nimport './index';\n",
    'src/services/index.ts': leaf,
    'src/services/nested/data.ts': "import '../index';\n",
    'src/utils/helper.ts': "import '@/config/settings';\nimport '../types';\n",
    'src/config/settings.ts': leaf,
    'src/types.ts': leaf,
  });
  assert.equal(result.status, 0, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics, []);
});

const layerRules = [
  ['services', ['services'], ['hooks', 'contexts', 'components', 'pages']],
  ['hooks and contexts', ['hooks', 'contexts'], ['components', 'pages']],
  ['utils', ['utils'], ['services', 'hooks', 'contexts', 'components', 'pages']],
  [
    'config and types',
    ['config', 'types'],
    ['services', 'utils', 'hooks', 'contexts', 'components', 'pages'],
  ],
];

for (const [group, layers, forbidden] of layerRules) {
  test(`rejects upward ${group} dependencies through imports, reexports and dynamic imports`, async (t) => {
    const cases = [];
    for (const layer of layers) {
      for (const target of forbidden) {
        for (const prefix of ['@/', '../']) {
          for (const syntax of Object.keys(syntaxes)) {
            cases.push({
              importer: `src/${layer}/probe${cases.length}.ts`,
              specifier: `${prefix}${target}/leaf`,
              syntax,
            });
          }
        }
      }
    }
    await restrictedCases(t, cases);
  });
}

// Direct-file cases are also matched by the narrower `目录/*` overrides. These
// nested importers are matched only by `目录/**`, so the directory lists in
// those blocks cannot be edited without failing here.
test('applies each directory restriction to nested importers', async (t) => {
  const cases = [];
  for (const [, layers, forbidden] of layerRules) {
    for (const layer of layers) {
      for (const target of forbidden) {
        for (const prefix of ['@/', '../../']) {
          cases.push({
            importer: `src/${layer}/nested/probe${cases.length}.ts`,
            specifier: `${prefix}${target}/leaf`,
          });
        }
      }
    }
  }
  await restrictedCases(t, cases);
});

test('allows only the exact cacheStorage storage service exceptions', async (t) => {
  const specifiers = ['@/', '../'].flatMap((prefix) =>
    ['storage', 'storage.js', 'guidanceStorage', 'guidanceStorage.js'].map(
      (service) => `${prefix}services/${service}`
    )
  );
  const files = { 'src/utils/cacheStorage.js': specifiers.map(syntaxes.import).join('') };
  for (const specifier of specifiers) {
    files[targetFile(specifier, 'src/utils/cacheStorage.js')] = leaf;
  }
  const result = await lint(t, files);
  assert.equal(result.status, 0, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics, []);
});

test('rejects cacheStorage non-whitelisted services, barrels and storage subpaths', async (t) => {
  for (const prefix of ['@/', '../']) {
    for (const target of [
      'services/other',
      'services',
      'services/index',
      'services/storage/index',
    ]) {
      for (const syntax of Object.keys(syntaxes)) {
        await t.test(`${syntax} ${prefix}${target}`, async (child) => {
          await restrictedCases(child, [
            { importer: 'src/utils/cacheStorage.js', specifier: `${prefix}${target}`, syntax },
          ]);
        });
      }
    }
  }
});

// The cacheStorage override replaces the whole src/utils/* rule for this file,
// so its own directory and composition-root patterns need direct cases.
test('applies upward and composition-root restrictions to the cacheStorage override', async (t) => {
  for (const specifier of [
    '@/hooks/leaf',
    '../hooks/leaf',
    '@/contexts/leaf',
    '@/components/leaf',
    '@/pages/leaf',
    '@/App',
    '@/index',
    '../App',
    '../index',
  ]) {
    await t.test(specifier, async (child) => {
      await restrictedCases(child, [{ importer: 'src/utils/cacheStorage.js', specifier }]);
    });
  }
});

test('keeps the cacheStorage service exception scoped to the exact existing file', async (t) => {
  await restrictedCases(t, [
    { importer: 'src/utils/other.js', specifier: '@/services/storage' },
    { importer: 'src/utils/nested/cacheStorage.js', specifier: '../../services/guidanceStorage' },
  ]);
});

test('rejects composition roots from direct lower layers and alias imports in nested files', async (t) => {
  const cases = [];
  for (const layer of ['services', 'hooks', 'contexts', 'utils', 'config', 'types']) {
    for (const root of ['App', 'index']) {
      for (const prefix of ['@/', '../']) {
        for (const syntax of Object.keys(syntaxes)) {
          cases.push({
            importer: `src/${layer}/probe${cases.length}.ts`,
            specifier: `${prefix}${root}`,
            syntax,
          });
        }
      }
      cases.push({
        importer: `src/${layer}/nested/probe${cases.length}.ts`,
        specifier: `@/${root}.tsx`,
      });
    }
  }
  await restrictedCases(t, cases);
});

test('rejects composition roots and upward imports from the standalone src/types.ts', async (t) => {
  for (const specifier of [
    '@/App',
    '@/index',
    './App',
    './index',
    './services/leaf',
    '@/utils/leaf',
  ]) {
    for (const syntax of Object.keys(syntaxes)) {
      await t.test(`${syntax} ${specifier}`, async (child) => {
        await restrictedCases(child, [{ importer: 'src/types.ts', specifier, syntax }]);
      });
    }
  }
});

test('detects a two-file cycle resolved through both alias and relative imports', async (t) => {
  const result = await lint(t, {
    'src/services/first.ts': "import '@/services/second';\n",
    'src/services/second.ts': "import './first';\n",
  });
  assert.equal(result.status, 1);
  assert.equal(result.diagnostics.length, 2, JSON.stringify(result.diagnostics));
  for (const diagnostic of result.diagnostics) {
    assert.match(diagnostic.code, /no-cycle/);
  }
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.filename.replaceAll('\\', '/')).sort(),
    ['src/services/first.ts', 'src/services/second.ts']
  );
});
