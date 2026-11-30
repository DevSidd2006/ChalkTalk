import { readFileSync } from 'node:fs';

const contents = readFileSync('.env.example', 'utf8');
const publicCredential = /^VITE_[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)\s*=/m;
if (publicCredential.test(contents)) {
  console.error('Public VITE credential variable found in .env.example');
  process.exit(1);
}
console.log('No public VITE credential variables found.');
