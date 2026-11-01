import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDocs } from '../check-docs.mjs';

async function fixture(t, files = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'otonei-docs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries({
    'README.md': '',
    'ARCHITECTURE.md': '',
    'AGENTS.md': '',
    'docs/guide.md': '',
    'docs/code-review-2026-10-11.md': '',
    'docs/OTONEI_技术栈与质量工具优化方案.md': '',
    ...files,
  })) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), content);
  }
  return root;
}

test('checks relative, root-relative, image, Unicode, escaped and titled destinations', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '[guide](docs/guide.md#section) ![image](docs/pic.svg "caption") [unicode](docs/%E4%B8%AD%20%E6%96%87.md) [angle](<docs/中 文.md>) [paren](docs/a(b).md) [escaped](docs/a\\(b\\).md)',
    'docs/guide.md': '[root](/ARCHITECTURE.md?view=1) [back](../README.md)',
    'docs/pic.svg': '',
    'docs/中 文.md': '',
    'docs/a(b).md': '',
  });
  const result = await checkDocs(root);
  assert.deepEqual(result.problems, []);
  assert.equal(result.checkedLinks, 8);
});

test('reports missing links, invalid encoding and undefined full references', async (t) => {
  const root = await fixture(t, {
    'README.md': '[bad](missing.md) ![bad](missing.png) [bad](%ZZ.md) [full][unknown]',
  });
  const result = await checkDocs(root);
  assert.equal(result.problems.length, 4);
  assert.match(result.problems.join('\n'), /missing.md/);
  assert.match(result.problems.join('\n'), /undefined link reference \[unknown\]/);
});

test('handles full, collapsed, shortcut and image references case-insensitively', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '[Full][Some Label] [some label][] [some label] ![pic][picture]\n\n[Some   Label]: docs/guide.md "Guide"\n[picture]: <docs/中 文.md>\n',
    'docs/中 文.md': '',
  });
  const result = await checkDocs(root);
  assert.deepEqual(result.problems, []);
  assert.equal(result.checkedLinks, 4);
});

test('ignores code fences, inline code, external schemes and fragment-only links', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '```md\n[bad](missing.md)\n```\n~~~\n[bad][missing]\n~~~\n`[bad](missing.md)` ``[bad](missing.md)``\n`multi\n[bad](missing.md)\nline`\n[web](https://example.invalid) [mail](mailto:x@y.invalid) [file](file:///C:/old.md) [protocol](//example.invalid) [anchor](#gone)\n- [x] task\n[`actual code label`](docs/guide.md)',
  });
  const result = await checkDocs(root);
  assert.deepEqual(result.problems, []);
  assert.equal(result.checkedLinks, 1);
});

test('excludes historical sources but still checks links pointing into them', async (t) => {
  const root = await fixture(t, {
    'README.md': '[archive](docs/archive/old.md)',
    'docs/archive/old.md': '[bad](missing.md)',
    'docs/code-review-2026-10-11.md': '[bad](missing.md)',
    'docs/OTONEI_技术栈与质量工具优化方案.md': '[bad](missing.md)',
  });
  const result = await checkDocs(root);
  assert.deepEqual(result.problems, []);
  assert.equal(result.files, 4);
  assert.equal(result.checkedLinks, 1);
});

test('checks Markdown under .github as well as docs', async (t) => {
  const root = await fixture(t, {
    '.github/PULL_REQUEST_TEMPLATE.md': '[guide](../docs/guide.md) [bad](../missing.md)',
  });
  const result = await checkDocs(root);
  assert.equal(result.files, 5);
  assert.equal(result.checkedLinks, 2);
  assert.match(result.problems.join('\n'), /PULL_REQUEST_TEMPLATE\.md: \.\.\/missing\.md/);

  await rm(path.join(root, '.github'), { recursive: true });
  assert.deepEqual((await checkDocs(root)).problems, []);
});

test('reports an exclusion that no longer matches a file', async (t) => {
  const root = await fixture(t);
  await rm(path.join(root, 'docs/code-review-2026-10-11.md'));
  assert.match(
    (await checkDocs(root)).problems.join('\n'),
    /Excluded document missing: docs\/code-review-2026-10-11\.md/
  );
});

test('fails when required entry documents are absent', async (t) => {
  const root = await fixture(t);
  await rm(path.join(root, 'ARCHITECTURE.md'));
  assert.match((await checkDocs(root)).problems.join('\n'), /ARCHITECTURE.md: ENOENT/);
});

test('requires the agent maintenance instructions entry document', async (t) => {
  const root = await fixture(t);
  await rm(path.join(root, 'AGENTS.md'));
  assert.match((await checkDocs(root)).problems.join('\n'), /AGENTS.md: ENOENT/);
});

test('checks both destinations of linked images', async (t) => {
  const root = await fixture(t, {
    'README.md': '[![valid badge](docs/icon.svg)](docs/guide.md)',
    'docs/icon.svg': '',
  });
  const valid = await checkDocs(root);
  assert.deepEqual(valid.problems, []);
  assert.equal(valid.checkedLinks, 2);

  await writeFile(path.join(root, 'README.md'), '[![badge](docs/icon.svg)](missing.md)');
  const brokenOuter = await checkDocs(root);
  assert.equal(brokenOuter.problems.length, 1);
  assert.match(brokenOuter.problems[0], /missing.md/);
  assert.equal(brokenOuter.checkedLinks, 2);

  await writeFile(path.join(root, 'README.md'), '[![badge](missing.svg)](missing.md)');
  const bothBroken = await checkDocs(root);
  assert.equal(bothBroken.problems.length, 2);
  assert.match(bothBroken.problems.join('\n'), /missing.svg/);
  assert.match(bothBroken.problems.join('\n'), /missing.md/);
  assert.equal(bothBroken.checkedLinks, 2);
});
