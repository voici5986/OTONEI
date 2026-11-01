import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const excluded = new Set([
  'docs/code-review-2026-10-11.md',
  'docs/OTONEI_技术栈与质量工具优化方案.md',
]);

// Keep this deliberately limited to repository Markdown: inline links/images and
// reference links. No network requests, HTML parsing, or heading-anchor checks.
function proseOnly(markdown) {
  let fence;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (fence) {
        if (
          marker &&
          marker[1][0] === fence[0] &&
          marker[1].length >= fence.length &&
          line.slice(marker[0].length).trim() === ''
        ) {
          fence = undefined;
        }
        return '';
      }
      if (marker) {
        fence = marker[1];
        return '';
      }
      return line;
    })
    .join('\n')
    .replace(/(`+)([\s\S]*?)\1(?!`)/g, '');
}

const normalizeLabel = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();
const destination = String.raw`(?:<([^>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^()\\])*\))*))`;

function linksIn(markdown) {
  const definitions = new Map();
  const links = [];
  const prose = proseOnly(markdown).replace(
    new RegExp(String.raw`^ {0,3}\[([^\]\n]+)\]:\s*${destination}(?:[^\n]*)$`, 'gm'),
    (_, label, angle, plain) => {
      definitions.set(normalizeLabel(label), angle ?? plain);
      return '';
    }
  );
  const inlinePattern = new RegExp(
    String.raw`!?\[[^\[\]\n]*\]\(\s*${destination}(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^\n]*\)))?\s*\)`,
    'g'
  );
  let withoutInline = prose;
  // Removing an image exposes its surrounding link: [![badge](icon.svg)](page.md).
  // Repeat so both destinations are checked, including when either is missing.
  while (true) {
    const previous = withoutInline;
    withoutInline = withoutInline.replace(inlinePattern, (_, angle, plain) => {
      links.push({ target: angle ?? plain });
      return '';
    });
    if (withoutInline === previous) break;
  }
  const withoutFullReferences = withoutInline.replace(
    /!?\[([^\]\n]*)\]\[([^\]\n]*)\]/g,
    (_, text, label) => {
      const key = normalizeLabel(label || text);
      links.push({ target: definitions.get(key), reference: key });
      return '';
    }
  );
  for (const match of withoutFullReferences.matchAll(/!?\[([^\]\n]+)\]/g)) {
    const key = normalizeLabel(match[1]);
    if (definitions.has(key)) links.push({ target: definitions.get(key), reference: key });
  }
  return links;
}

export async function checkDocs(root) {
  const files = ['README.md', 'ARCHITECTURE.md', 'AGENTS.md'];
  const problems = [];
  async function collect(directory, required = true) {
    let entries;
    try {
      entries = await readdir(path.join(root, directory), { withFileTypes: true });
    } catch (error) {
      if (required) problems.push(`${directory}: ${error.code}`);
      return;
    }
    for (const entry of entries) {
      const relative = `${directory}/${entry.name}`;
      if (relative === 'docs/archive' || excluded.has(relative)) continue;
      if (entry.isDirectory()) await collect(relative);
      else if (entry.isFile() && entry.name.endsWith('.md')) files.push(relative);
    }
  }
  await collect('docs');
  // GitHub templates live outside docs/ but are still repository Markdown.
  await collect('.github', false);
  // A renamed historical document must not silently fall back into checking.
  for (const file of excluded) {
    try {
      await access(path.join(root, file));
    } catch {
      problems.push(`Excluded document missing: ${file}; update the exclusion list`);
    }
  }
  let checkedLinks = 0;
  for (const file of files.sort()) {
    let markdown;
    try {
      markdown = await readFile(path.join(root, file), 'utf8');
    } catch (error) {
      problems.push(`${file}: ${error.code}`);
      continue;
    }
    for (const { target, reference } of linksIn(markdown)) {
      if (target === undefined) {
        problems.push(`${file}: undefined link reference [${reference}]`);
        continue;
      }
      if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(target)) continue;
      const local = target.split(/[?#]/, 1)[0];
      if (!local) continue;
      checkedLinks += 1;
      try {
        const decoded = decodeURIComponent(local).replace(/\\([\\()[\] ])/g, '$1');
        const resolved = decoded.startsWith('/')
          ? path.resolve(root, `.${decoded}`)
          : path.resolve(root, path.dirname(file), decoded);
        await access(resolved);
      } catch (error) {
        problems.push(`${file}: ${target} (${error.code ?? error.message})`);
      }
    }
  }
  return { files: files.length, checkedLinks, problems };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const result = await checkDocs(fileURLToPath(new URL('../', import.meta.url)));
  if (result.problems.length) {
    console.error(['Documentation link check failed:', ...result.problems].join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `Documentation links OK: ${result.files} Markdown files, ${result.checkedLinks} local links.`
    );
  }
}
