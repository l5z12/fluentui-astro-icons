import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const temporary = await mkdtemp(join(tmpdir(), 'fluent-astro-icons-consumer-'));

async function exists(path: string): Promise<boolean> {
  try { await access(path); return true; }
  catch { return false; }
}

function run(command: string[], cwd = temporary): Promise<string> {
  const [executable, ...args] = command;
  const useCmd = executable !== process.execPath && process.platform === 'win32';
  const target = useCmd ? (process.env.ComSpec ?? 'cmd.exe') : executable!;
  const finalArgs = useCmd ? ['/d', '/c', executable!, ...args] : args;
  return new Promise((resolveOutput, reject) => {
    const child = spawn(target, finalArgs, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code !== 0) reject(new Error(`${command.join(' ')} failed\n${stdout}\n${stderr}`));
      else resolveOutput(stdout);
    });
  });
}

try {
  const packedManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  await run(['npm', 'pack', '--ignore-scripts', `--pack-destination=${temporary}`], root);
  const archive = join(temporary, `${packedManifest.name}-${packedManifest.version}.tgz`);
  if (!await exists(archive)) throw new Error(`npm pack did not write ${archive}`);
  await writeFile(join(temporary, 'package.json'), JSON.stringify({
    name: 'fluent-astro-icons-consumer',
    private: true,
    type: 'module',
    dependencies: { 'fluentui-astro-icons': `file:${archive.replaceAll('\\', '/')}` },
  }));
  await run(['npm', 'install', '--ignore-scripts', '--no-fund', '--no-audit']);
  const packedRoot = join(temporary, 'node_modules/fluentui-astro-icons');
  for (const file of ['Icon.astro', 'src/render.ts', 'src/load.ts', 'src/serialize.ts', 'LICENSE', 'CHANGELOG.md', 'THIRD_PARTY_NOTICES.md', 'README.md']) {
    if (!await exists(join(packedRoot, file))) throw new Error(`Missing published file: ${file}`);
  }
  if (await exists(join(packedRoot, 'playground/src/pages/index.astro'))) throw new Error('Package includes the playground');
  if (await exists(join(packedRoot, 'scripts/publish-first.ts'))) throw new Error('Package includes publish scripts');
  if (await exists(join(packedRoot, 'tests/render.test.ts'))) throw new Error('Package includes tests');
  const packedPackage = JSON.parse(await readFile(join(packedRoot, 'package.json'), 'utf8'));
  if (packedPackage.private) throw new Error('Package is marked private and cannot be published');
  if (packedPackage.type !== 'module') throw new Error('Published package must be ESM');
  if (packedPackage.license !== 'MIT') throw new Error('Published package must keep the MIT license');
  if (packedPackage.exports?.['.'] !== './Icon.astro') throw new Error('Package root export must be Icon.astro');
  const upstream = JSON.parse(await readFile(join(root, 'node_modules/fluentui-web-icons/package.json'), 'utf8'));
  if (packedPackage.version !== upstream.version) throw new Error(`Package version ${packedPackage.version} must match fluentui-web-icons ${upstream.version}`);
  if (packedPackage.dependencies?.['fluentui-web-icons'] !== upstream.version) {
    throw new Error(`Published dependency fluentui-web-icons ${packedPackage.dependencies?.['fluentui-web-icons']} must match ${upstream.version}`);
  }
  await writeFile(join(temporary, 'consumer.ts'), `
import { renderIcon } from 'fluentui-astro-icons/render';
const html = await renderIcon({ name: 'home', size: 24, label: 'Home' });
if (!html.includes('<svg') || !html.includes('aria-label="Home"') || html.includes('<script')) throw new Error('Packed render export is broken');
`);
  await build({
    entryPoints: [join(temporary, 'consumer.ts')],
    outfile: join(temporary, 'consumer.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    external: ['fluentui-web-icons'],
  });
  await run([process.execPath, 'consumer.mjs']);
  await run([process.execPath, join(root, 'node_modules/publint/src/cli.js'), '--pack', 'npm'], root);
  const packedBytes = (await stat(archive)).size;
  if (packedBytes > 2 * 1024 * 1024) throw new Error(`Tarball is ${(packedBytes / 1024).toFixed(1)} KiB; the Astro wrapper should stay small`);
  console.log(`Packed consumer can import fluentui-astro-icons/render. Archive: ${(packedBytes / 1024).toFixed(1)} KiB.`);
} finally {
  const parent = resolve(tmpdir());
  if (!resolve(temporary).startsWith(parent + sep) || !temporary.split(sep).at(-1)?.startsWith('fluent-astro-icons-consumer-')) throw new Error('Unsafe cleanup path');
  await rm(temporary, { recursive: true, force: true });
}
