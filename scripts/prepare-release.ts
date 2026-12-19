import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const upstream = JSON.parse(await readFile(join(root, 'node_modules/fluentui-web-icons/package.json'), 'utf8'));
const version = String(upstream.version ?? '');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Unexpected fluentui-web-icons version: ${version}`);
const expected = process.argv[2];
if (version !== expected) {
  throw new Error(`Expected fluentui-web-icons ${expected ?? '(missing target)'}, but installed ${version}. Refusing to prepare a different release.`);
}

const packagePath = join(root, 'package.json');
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
if (pkg.version !== version || pkg.dependencies['fluentui-web-icons'] !== version) {
  pkg.version = version;
  pkg.dependencies = { ...pkg.dependencies, 'fluentui-web-icons': version };
  await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
}

const readmePath = join(root, 'README.md');
const readme = await readFile(readmePath, 'utf8');
await writeFile(readmePath, readme.replace(/`\d+\.\d+\.\d+`\. Family data/, `\`${version}\`. Family data`));

const changelogPath = join(root, 'CHANGELOG.md');
const changelog = await readFile(changelogPath, 'utf8');
const heading = `## ${version}`;
if (!changelog.includes(`\n${heading}\n`) && !changelog.startsWith(`${heading}\n`)) {
  const entry = `${heading}\n\n- Sync icon artwork from \`fluentui-web-icons\` ${version}.\n`;
  await writeFile(changelogPath, changelog.replace('# Changelog\n', `# Changelog\n\n${entry}`));
}
console.log(`Package version set to ${version} to match fluentui-web-icons.`);
