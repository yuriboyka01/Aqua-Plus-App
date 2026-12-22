import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const testDirectory = 'tests';
const credentialAssignments = [
  /\.call\s*\(\s*\w*(?:password|passInput)\w*\s*,\s*['"][^'"\r\n]+['"]/i,
  /(?:password|passInput)\w*\.value\s*=\s*['"][^'"\r\n]+['"]/i,
];

for (const name of readdirSync(testDirectory, { recursive: true })) {
  if (!/\.[cm]?[jt]sx?$/i.test(name)) continue;
  const path = join(testDirectory, name);
  const source = readFileSync(path, 'utf8');
  if (credentialAssignments.some((pattern) => pattern.test(source))) {
    console.error(`Hardcoded password input in ${path}. Use an emulator identity.`);
    process.exitCode = 1;
  }
}
