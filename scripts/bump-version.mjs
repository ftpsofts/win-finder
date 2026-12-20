// Single-source version bumper for WinFinder.
// Usage:
//   node scripts/bump-version.mjs patch|minor|major|X.Y.Z [--dry-run]
//   node scripts/bump-version.mjs --from-commits [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const JSON_FILES = [
  'package.json',
  'apps/winfinder-core/package.json',
  'apps/winfinder-core/src-tauri/tauri.conf.json',
  'packages/plugin-sdk/package.json',
  'packages/shared-types/package.json',
  'packages/theme-sdk/package.json',
  'plugins/win32-shell-bridge/manifest.json',
  'themes/macos-liquid-finder/package.json',
  'themes/macos-liquid-finder/theme.json',
];

const INTERNAL_DEPS = [
  '@winfinder/plugin-sdk',
  '@winfinder/shared-types',
  '@winfinder/theme-sdk',
];

function parseSemver(v) {
  const m = v.trim().match(SEMVER_RE);
  if (!m) throw new Error(`Invalid SemVer version: "${v}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function incrementSemver(current, kind) {
  const [maj, min, pat] = parseSemver(current);
  if (kind === 'major') return `${maj + 1}.0.0`;
  if (kind === 'minor') return `${maj}.${min + 1}.0`;
  if (kind === 'patch') return `${maj}.${min}.${pat + 1}`;
  parseSemver(kind);
  return kind;
}

function detectBumpFromCommits() {
  let range = '';
  try {
    const tag = execSync('git describe --tags --abbrev=0 --match "v[0-9]*.[0-9]*.[0-9]*"', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (tag) range = `${tag}..HEAD`;
  } catch {
    range = '';
  }
  const log = execSync(`git log ${range} --format=%s%n%b%n---END---`, {
    encoding: 'utf8',
  });
  let bump = 'none';
  for (const raw of log.split('---END---')) {
    const msg = raw.trim();
    if (!msg) continue;
    const subject = msg.split('\n')[0] ?? '';
    if (/^[a-z]+(\([^)]*\))?!:/.test(subject) || /BREAKING CHANGE:/m.test(msg)) {
      return 'major';
    }
    if (/^feat(\([^)]*\))?:/.test(subject)) {
      bump = 'minor';
    } else if (/^(fix|perf)(\([^)]*\))?:/.test(subject) && bump === 'none') {
      bump = 'patch';
    }
  }
  return bump;
}

function writeOutput(key, value) {
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  }
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const target = args.find((a) => !a.startsWith('--'));

if (!target && !args.includes('--from-commits')) {
  console.error('Usage: node scripts/bump-version.mjs <patch|minor|major|X.Y.Z|--from-commits> [--dry-run]');
  process.exit(1);
}

const rootPkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const current = rootPkg.version;
const bumpKind = args.includes('--from-commits') ? detectBumpFromCommits() : target;

if (bumpKind === 'none') {
  console.log(`No release-worthy commits since last tag (staying at ${current}).`);
  writeOutput('bump', 'none');
  writeOutput('version', current);
  process.exit(0);
}

const next = incrementSemver(current, bumpKind);
console.log(`${dryRun ? '[dry-run] ' : ''}Version bump (${bumpKind}): ${current} -> ${next}`);
writeOutput('bump', bumpKind);
writeOutput('prev_version', current);
writeOutput('version', next);

if (dryRun) process.exit(0);

// 1. JSON manifests & package.json files
for (const rel of JSON_FILES) {
  const full = path.resolve(rel);
  const raw = fs.readFileSync(full, 'utf8');
  const trailingNewline = raw.endsWith('\n') ? '\n' : '';
  const data = JSON.parse(raw);
  data.version = next;
  if (data.dependencies) {
    for (const dep of INTERNAL_DEPS) {
      if (dep in data.dependencies) data.dependencies[dep] = next;
    }
  }
  fs.writeFileSync(full, `${JSON.stringify(data, null, 2)}${trailingNewline}`);
}

// 2. Cargo.toml [workspace.package] version
const cargoPath = path.resolve('Cargo.toml');
const cargoRaw = fs.readFileSync(cargoPath, 'utf8');
const cargoUpdated = cargoRaw.replace(
  /(\[workspace\.package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
  `$1${next}$2`,
);
if (cargoUpdated === cargoRaw) {
  throw new Error('Failed to update [workspace.package].version in Cargo.toml');
}
fs.writeFileSync(cargoPath, cargoUpdated);

// 3. TypeScript version literals
const tsTargets = [
  { file: 'apps/winfinder-core/src/ipc/testBridge.ts', re: /(appVersion:\s*')[^']+(')/ },
  { file: 'packages/shared-types/src/index.ts', re: /(\bversion:\s*')[^']+(')/ },
];
for (const t of tsTargets) {
  const full = path.resolve(t.file);
  const raw = fs.readFileSync(full, 'utf8');
  const updated = raw.replace(t.re, `$1${next}$2`);
  if (updated === raw) throw new Error(`Failed to update version literal in ${t.file}`);
  fs.writeFileSync(full, updated);
}

console.log(`Updated 12 versioned files to ${next}.`);
console.log('Next: run `npm install --package-lock-only` and `cargo update -w` to sync lockfiles.');
