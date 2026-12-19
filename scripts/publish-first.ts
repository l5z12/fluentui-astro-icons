import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const name = String(pkg.name);
const version = String(pkg.version);

if (await npmHasVersion(name, version)) {
  throw new Error(`${name}@${version} is already on npm. After trusted publishers are configured, push a version tag.`);
}
if (await npmListed(name)) {
  throw new Error(`${name} is already on npm. Later versions publish from GitHub Actions, not this script.`);
}

process.env.GITHUB_REPOSITORY ||= 'l5z12/fluentui-astro-icons';
if (await spawnInherit(process.execPath, ['scripts/set-publish-metadata.ts']) !== 0) process.exit(1);

const whoami = await spawnCapture('npm', ['whoami']);
const identity = `${whoami.stdout}${whoami.stderr}`.trim();
if (whoami.code !== 0) throw new Error('Run npm login before pnpm run release:first');
console.log(`Publishing ${name}@${version} as ${identity} from this machine.`);
console.log('Add GitHub Actions trusted publishers after this succeeds; automation cannot be the first publisher.');

process.exit(await spawnInherit('npm', ['publish', '--access', 'public']));

function spawnInherit(command: string, args: string[]): Promise<number> {
  const useCmd = command !== process.execPath && process.platform === 'win32';
  const target = useCmd ? (process.env.ComSpec ?? 'cmd.exe') : command;
  const finalArgs = useCmd ? ['/d', '/c', command, ...args] : args;
  return new Promise((resolveExit, reject) => {
    const child = spawn(target, finalArgs, { cwd: root, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => resolveExit(code ?? 1));
  });
}

function spawnCapture(command: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const useCmd = command !== process.execPath && process.platform === 'win32';
  const target = useCmd ? (process.env.ComSpec ?? 'cmd.exe') : command;
  const finalArgs = useCmd ? ['/d', '/c', command, ...args] : args;
  return new Promise((resolveExit, reject) => {
    const child = spawn(target, finalArgs, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => resolveExit({ code: code ?? 1, stdout, stderr }));
  });
}

async function npmListed(packageName: string): Promise<boolean> {
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(packageName)}`, { headers: { accept: 'application/json', 'user-agent': 'fluentui-astro-icons-sync' } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Failed to read ${packageName} from npm (${response.status})`);
  return true;
}

async function npmHasVersion(packageName: string, packageVersion: string): Promise<boolean> {
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(packageName)}/${encodeURIComponent(packageVersion)}`, { headers: { accept: 'application/json', 'user-agent': 'fluentui-astro-icons-sync' } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Failed to read ${packageName}@${packageVersion} from npm (${response.status})`);
  return true;
}
