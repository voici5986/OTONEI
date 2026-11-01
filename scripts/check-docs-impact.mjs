import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const MAP = 'docs/documentation-map.json';
const REVIEW = 'docs/change-review.json';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const split = (bytes) => bytes.toString('utf8').split('\0').filter(Boolean);

function semver(value) {
  if (typeof value !== 'string') return null;
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(
      value
    );
  if (!match || match[0] !== value) return null;
  const prerelease = match[4]?.split('.') ?? [];
  if (prerelease.some((part) => /^\d+$/.test(part) && part.length > 1 && part[0] === '0'))
    return null;
  return { core: match.slice(1, 4).map(BigInt), prerelease };
}

function advancesVersion(before, after) {
  const oldVersion = semver(before);
  const newVersion = semver(after);
  if (!oldVersion || !newVersion) return false;
  for (let i = 0; i < 3; i++) {
    if (oldVersion.core[i] !== newVersion.core[i]) return newVersion.core[i] > oldVersion.core[i];
  }
  const oldPre = oldVersion.prerelease;
  const newPre = newVersion.prerelease;
  if (!oldPre.length || !newPre.length) return oldPre.length > 0 && newPre.length === 0;
  for (let i = 0; i < Math.max(oldPre.length, newPre.length); i++) {
    if (oldPre[i] === undefined) return true;
    if (newPre[i] === undefined) return false;
    if (oldPre[i] === newPre[i]) continue;
    const oldNumeric = /^\d+$/.test(oldPre[i]);
    const newNumeric = /^\d+$/.test(newPre[i]);
    if (oldNumeric !== newNumeric) return oldNumeric;
    return oldNumeric ? BigInt(newPre[i]) > BigInt(oldPre[i]) : newPre[i] > oldPre[i];
  }
  return false;
}

function versionOnlyChange(before, after) {
  try {
    const oldPackage = JSON.parse(before);
    const newPackage = JSON.parse(after);
    if (
      !oldPackage ||
      !newPackage ||
      typeof oldPackage !== 'object' ||
      typeof newPackage !== 'object' ||
      Array.isArray(oldPackage) ||
      Array.isArray(newPackage)
    )
      return false;
    const { version: oldVersion, ...oldContent } = oldPackage;
    const { version: newVersion, ...newContent } = newPackage;
    return advancesVersion(oldVersion, newVersion) && isDeepStrictEqual(oldContent, newContent);
  } catch {
    return false;
  }
}

function makeGit(root) {
  function git(...argv) {
    return gitInput(undefined, ...argv);
  }
  function gitInput(input, ...argv) {
    try {
      return execFileSync('git', argv, {
        cwd: root,
        maxBuffer: 32 * 1024 * 1024,
        input,
        stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      throw new Error(`Git ${argv[0]} failed: ${error.stderr?.toString().trim() || error.message}`);
    }
  }
  return { git, gitInput };
}

function parseArgs(args) {
  let staged = false;
  let base;
  let head;
  let event;
  let mergeBase = false;
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (seen.has(option)) throw new Error(`Duplicate option: ${option}`);
    seen.add(option);
    if (option === '--staged') staged = true;
    else if (option === '--merge-base') mergeBase = true;
    else if (['--base', '--head', '--event'].includes(option)) {
      const value = args[++i];
      if (!value || value.startsWith('-')) throw new Error(`Missing value for ${option}`);
      if (option === '--base') base = value;
      if (option === '--head') head = value;
      if (option === '--event') event = value;
    } else throw new Error(`Unknown option: ${option}`);
  }
  if (event && (base || head || staged || mergeBase))
    throw new Error('--event cannot be combined with snapshot options');
  if (staged && (base || head || mergeBase))
    throw new Error('--staged cannot be combined with range options');
  if (Boolean(base) !== Boolean(head) || (mergeBase && !base))
    throw new Error('Use --base REF --head REF together');
  return { staged, base, head, event, mergeBase };
}

function validPath(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    !value.startsWith('/') &&
    !value.includes('\\') &&
    !value.split('/').includes('..')
  );
}

function validateMap(map) {
  if (
    !map ||
    map.version !== 1 ||
    !Array.isArray(map.groups) ||
    !map.groups.length ||
    !validPath(map.fallbackDoc)
  )
    throw new Error('Invalid documentation map');
  const ids = new Set();
  for (const group of map.groups) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(group.id) ||
      ids.has(group.id) ||
      !Array.isArray(group.sources) ||
      !group.sources.length ||
      !Array.isArray(group.docs) ||
      !group.docs.length ||
      ![...group.sources, ...group.docs].every(validPath)
    )
      throw new Error('Invalid documentation map group');
    ids.add(group.id);
    if (
      group.sources.some(
        (pattern) =>
          pattern.includes('*') && (!pattern.endsWith('/**') || pattern.slice(0, -3).includes('*'))
      )
    )
      throw new Error('Map supports exact paths and directory/** patterns only');
    if (group.docs.some((doc) => !doc.endsWith('.md') || doc.includes('*')))
      throw new Error('Map docs must be exact Markdown paths');
    if (
      group.versionOnlyChangelog !== undefined &&
      (group.versionOnlyChangelog !== 'CHANGELOG.md' || !group.sources.includes('package.json'))
    )
      throw new Error(
        'versionOnlyChangelog requires explicit package.json ownership and CHANGELOG.md'
      );
  }
  if (!map.fallbackDoc.endsWith('.md')) throw new Error('fallbackDoc must be a Markdown path');
  return map;
}

function validateReview(review) {
  if (
    review.version !== 1 ||
    !review.unchanged ||
    typeof review.unchanged !== 'object' ||
    Array.isArray(review.unchanged)
  )
    throw new Error('Invalid change-review.json');
  for (const [id, entry] of Object.entries(review.unchanged)) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(id) ||
      !entry ||
      !/^[a-f0-9]{64}$/.test(entry.fingerprint) ||
      typeof entry.reason !== 'string' ||
      entry.reason.trim().length < 20
    )
      throw new Error(
        `Invalid no-change evidence for ${id}: provide fingerprint and specific reason (20+ characters)`
      );
  }
  return review;
}

export function checkImpact(root, args = []) {
  const parsed = parseArgs(args);
  const { staged, event } = parsed;
  let { base, head, mergeBase } = parsed;
  const { git, gitInput } = makeGit(root);
  const emptyTree = () => git('hash-object', '-t', 'tree', '--stdin').toString().trim();
  if (event) {
    const payload = JSON.parse(readFileSync(path.resolve(root, event), 'utf8'));
    const sha = (value) => typeof value === 'string' && /^[a-f0-9]{40,64}$/i.test(value);
    if (payload.pull_request) {
      base = payload.pull_request.base?.sha;
      head = payload.pull_request.head?.sha;
      mergeBase = true;
      if (!sha(base) || !sha(head)) throw new Error('Malformed pull request event SHAs');
    } else {
      if (
        !sha(payload.before) ||
        !sha(payload.after) ||
        !payload.ref?.startsWith('refs/heads/') ||
        /^0+$/.test(payload.after)
      ) {
        throw new Error('Expected a branch push event with valid before/after SHAs');
      }
      base = /^0+$/.test(payload.before) ? emptyTree() : payload.before;
      head = payload.after;
    }
  }
  if (split(git('ls-files', '--unmerged', '-z')).length)
    throw new Error('Resolve unmerged index entries before checking documentation');
  const committed = Boolean(head);
  const resolveCommit = (ref) => git('rev-parse', '--verify', `${ref}^{commit}`).toString().trim();
  if (committed) {
    head = resolveCommit(head);
    if (base !== emptyTree()) base = resolveCommit(base);
    if (mergeBase) base = git('merge-base', base, head).toString().trim();
  } else base = resolveCommit('HEAD');
  const baseFiles = new Set(split(git('ls-tree', '-r', '--name-only', '-z', base)));
  const targetFiles = new Set(
    split(
      committed
        ? git('ls-tree', '-r', '--name-only', '-z', head)
        : git('ls-files', '-z', '--cached', ...(staged ? [] : ['--others', '--exclude-standard']))
    )
  );
  function content(file, before = false) {
    if (before) return baseFiles.has(file) ? git('show', `${base}:${file}`) : null;
    if (!targetFiles.has(file)) return null;
    if (committed || staged) return git('show', `${committed ? head : ''}:${file}`);
    try {
      return readFileSync(path.join(root, file));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  function contentIdentity(file, bytes, before = false) {
    if (bytes === null) return null;
    // Worktree text must have the same identity as `git add` would produce.
    // Git applies path-specific clean filters/attributes and preserves binary bytes.
    // Index and commit blobs are already clean: never filter those bytes again.
    return gitInput(
      bytes,
      'hash-object',
      before || staged || committed ? '--no-filters' : `--path=${file}`,
      '--stdin'
    )
      .toString()
      .trim();
  }
  function json(file, before, optional = false) {
    const bytes = content(file, before);
    if (!bytes) {
      if (optional) return null;
      throw new Error(`Required evidence missing: ${file}`);
    }
    try {
      return JSON.parse(bytes.toString('utf8'));
    } catch {
      throw new Error(`Invalid JSON: ${file}`);
    }
  }
  const targetMap = validateMap(json(MAP, false));
  const previous = json(MAP, true, true);
  const maps = previous ? [validateMap(previous), targetMap] : [targetMap];
  const review = validateReview(json(REVIEW, false, true) ?? { version: 1, unchanged: {} });
  const raw = split(
    git(
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      base,
      ...(committed ? [head] : staged ? ['--cached'] : []),
      '--'
    )
  );
  const changes = new Map();
  for (let i = 0; i < raw.length; i += 2) changes.set(raw[i + 1], raw[i]);
  if (!committed && !staged)
    for (const file of split(git('ls-files', '--others', '--exclude-standard', '-z')))
      changes.set(file, 'A');
  const isDoc = (file) => file.endsWith('.md') || file === REVIEW;
  const matches = (file, pattern) =>
    pattern.endsWith('/**') ? file.startsWith(pattern.slice(0, -2)) : file === pattern;
  function releaseChangelogUpdated(group, packageFile) {
    const doc = group.versionOnlyChangelog;
    // `A` covers the first release that creates CHANGELOG.md; later releases modify it.
    if (!doc || (changes.get(doc) !== 'M' && changes.get(doc) !== 'A')) return false;
    const after = content(doc);
    if (after === null) return false;
    if (contentIdentity(doc, content(doc, true), true) === contentIdentity(doc, after))
      return false;
    return versionOnlyChange(content(packageFile, true), content(packageFile));
  }
  const groups = new Map();
  for (const [file, status] of changes) {
    if (isDoc(file)) continue;
    const applicable = maps.flatMap((map) =>
      map.groups.filter((group) => group.sources.some((pattern) => matches(file, pattern)))
    );
    if (!applicable.length)
      for (const map of maps) applicable.push({ id: 'fallback', docs: [map.fallbackDoc] });
    for (const group of applicable) {
      if (!groups.has(group.id))
        groups.set(group.id, { sources: new Map(), requirements: new Map() });
      const affected = groups.get(group.id);
      affected.sources.set(file, {
        path: file,
        status,
        before: content(file, true),
        after: content(file),
      });
      // A release's advancing version-only package edit documents itself in the
      // same snapshot's changelog. Other sources retain their normal obligations.
      const docs =
        file === 'package.json' && releaseChangelogUpdated(group, file)
          ? [group.versionOnlyChangelog]
          : group.docs;
      affected.requirements.set(JSON.stringify(docs), docs);
    }
  }
  function missingDocMessage(doc) {
    const message = `Required authoritative document missing from this snapshot: ${doc}`;
    // The pre-commit path reads the index, so a created but unstaged document looks absent.
    return !committed && staged && existsSync(path.join(root, doc))
      ? `${message} (present in the worktree but not staged)`
      : message;
  }
  const problems = [];
  for (const doc of new Set(
    maps.flatMap((map) => [
      map.fallbackDoc,
      ...map.groups.flatMap((group) => [
        ...group.docs,
        ...(group.versionOnlyChangelog ? [group.versionOnlyChangelog] : []),
      ]),
    ])
  )) {
    if (!content(doc)) problems.push(missingDocMessage(doc));
  }
  const reports = [];
  for (const [id, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const sources = [...group.sources.values()]
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
      .map(({ path: file, status, before, after }) => ({
        path: file,
        status,
        before: contentIdentity(file, before, true),
        after: contentIdentity(file, after),
      }));
    const fingerprint = hash(JSON.stringify({ version: 1, group: id, sources }));
    const requirements = [...group.requirements.values()];
    const updated = requirements.every((docs) =>
      docs.some((doc) => changes.has(doc) && content(doc) !== null)
    );
    const exempt = review.unchanged[id]?.fingerprint === fingerprint;
    reports.push({ id, sources, docs: requirements, fingerprint, satisfied: updated || exempt });
    if (!updated && !exempt)
      problems.push(
        `${id}: update one document from each listed target set in this snapshot, or record this fingerprint with a specific reason in ${REVIEW}`
      );
  }
  return { reports, problems };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = checkImpact(process.cwd(), process.argv.slice(2));
    for (const report of result.reports)
      console.log(
        `${report.id}: ${report.sources.map((source) => `${source.status} ${source.path}`).join(', ')}\n  docs: ${report.docs.map((docs) => docs.join(' OR ')).join(' AND ')}\n  fingerprint: ${report.fingerprint}`
      );
    if (result.problems.length) {
      console.error(result.problems.join('\n'));
      process.exitCode = 1;
    } else console.log(`Documentation impact OK: ${result.reports.length} affected groups.`);
  } catch (error) {
    console.error(`Documentation impact failed: ${error.message}`);
    process.exitCode = 1;
  }
}
