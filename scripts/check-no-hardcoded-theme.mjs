// Guardrail check: ensure apps/winfinder-core contains zero hardcoded macOS traffic-light colors or Finder theme styles.
import fs from 'node:fs';
import path from 'node:path';

const CORE_SRC = path.resolve('apps/winfinder-core/src');
const FORBIDDEN_PATTERNS = [
  { regex: /#FF5F57/i, reason: 'Hardcoded macOS close traffic-light color in core' },
  { regex: /#FEBC2E/i, reason: 'Hardcoded macOS minimize traffic-light color in core' },
  { regex: /#28C840/i, reason: 'Hardcoded macOS maximize traffic-light color in core' },
  { regex: /#ff5f57/i, reason: 'Hardcoded macOS close traffic-light color in core' },
  { regex: /#febc2e/i, reason: 'Hardcoded macOS minimize traffic-light color in core' },
  { regex: /#28c840/i, reason: 'Hardcoded macOS maximize traffic-light color in core' },
  { regex: /cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/i, reason: 'Hardcoded Finder Tahoe animation curve in core' },
];

function walk(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else if (/\.(ts|tsx|js|jsx|css|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const files = walk(CORE_SRC);
const violations = [];

for (const file of files) {
  // Ignore test files asserting absence or using synthetic fixtures
  if (file.includes('.test.') || file.includes('__tests__') || file.includes('test-bridge')) continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(content)) {
      violations.push(`${path.relative(process.cwd(), file)}: ${rule.reason} (${rule.regex})`);
    }
  }
}

if (violations.length > 0) {
  console.error('Hardcoded theme guardrail violations found in apps/winfinder-core/src:');
  for (const v of violations) console.error('  -', v);
  process.exit(1);
}

console.log(`Checked ${files.length} files in apps/winfinder-core/src — 0 hardcoded theme violations.`);
