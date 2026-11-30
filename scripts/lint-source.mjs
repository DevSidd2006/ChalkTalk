import fs from 'node:fs';
import path from 'node:path';

const roots = ['src', 'api'];
const extensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);
const forbidden = [
  { pattern: /\beval\s*\(/, message: 'arbitrary eval is not allowed' },
  { pattern: /\bnew\s+Function\s*\(/, message: 'dynamic Function execution is not allowed' },
  { pattern: /dangerouslySetInnerHTML/, message: 'unsanitized HTML injection is not allowed' },
  { pattern: /VITE_[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)/i, message: 'client-exposed credential variable is not allowed' },
];

function collect(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return collect(full);
    return extensions.has(path.extname(entry.name)) ? [full] : [];
  });
}

const failures = [];
for (const file of roots.flatMap(collect)) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of forbidden) {
      if (rule.pattern.test(line)) failures.push(`${file}:${index + 1}: ${rule.message}`);
    }
    if (/\s+$/.test(line)) failures.push(`${file}:${index + 1}: trailing whitespace`);
  });
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Source lint passed (${roots.join(', ')}).`);
}
