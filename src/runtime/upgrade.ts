import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, realpath, access } from 'node:fs/promises';
import { dirname, join, resolve, basename, sep } from 'node:path';
import { homedir } from 'node:os';

type Manager = 'npm' | 'bun' | 'pnpm' | 'yarn' | 'vp';
export interface UpgradePlan {
  manager: Manager;
  args: string[];
  cwd: string;
}
const exec = promisify(execFile);
const output = async (command: string, args: string[]) => {
  const result = await exec(command, args, {
    timeout: 5000,
    env: { ...process.env, NO_COLOR: '1' },
    shell: process.platform === 'win32',
  });
  return result.stdout.trim();
};
const exists = async (path: string) => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

type PackageManifest = Record<string, unknown> & {
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
  optionalDependencies?: Record<string, unknown>;
  packageManager?: string;
};

type LockfileCheck = { name: Manager; found: boolean };

const LOCKFILES: Record<Manager, string[]> = {
  npm: ['package-lock.json'],
  bun: ['bun.lock', 'bun.lockb'],
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
  vp: [],
};

async function detectManagerByLockfiles(project: string): Promise<Manager | undefined> {
  const results = await Promise.all(
    (['npm', 'bun', 'pnpm', 'yarn'] as const).map(async (name): Promise<LockfileCheck> => {
      const found = (
        await Promise.all(LOCKFILES[name].map(async (file) => exists(join(project, file))))
      ).some(Boolean);
      return { name, found };
    })
  );
  const onlyOne = results.filter((item) => item.found);
  return onlyOne.length === 1 ? onlyOne[0]!.name : undefined;
}

function detectManagerFromManifest(manifest: PackageManifest): Manager | undefined {
  const declared =
    typeof manifest.packageManager === 'string' ? manifest.packageManager.split('@')[0] : undefined;
  if (declared === undefined) return undefined;
  return ['npm', 'bun', 'pnpm', 'yarn'].includes(declared) ? (declared as Manager) : undefined;
}

function managerArgs(manager: Manager, manifest: PackageManifest): string[] {
  const args = manager === 'npm' ? ['install'] : ['add'];
  if (manifest.devDependencies?.['dspi'])
    args.push(manager === 'npm' || manager === 'pnpm' ? '--save-dev' : '--dev');
  else if (manifest.optionalDependencies?.['dspi'])
    args.push(manager === 'npm' ? '--save-optional' : '--optional');
  args.push('dspi@latest');
  return args;
}

async function detectVpGlobalInstall(
  query: (command: string, args: string[]) => Promise<string>,
  vpPackage: string,
  installation: string,
  installed: string
): Promise<UpgradePlan | undefined> {
  if (!isVpLayout(installed, vpPackage)) return undefined;
  try {
    const packages: unknown = JSON.parse(await query('vp', ['list', '--global', 'dspi', '--json']));
    if (
      Array.isArray(packages) &&
      // The vp layout is packages/<name>/<install-id>/node_modules/<name>, so
      // the registered installId is the basename of the installation
      // directory — the parent of the packages/<name> entry.
      packages.some((item) => item?.name === 'dspi' && item?.installId === basename(installation))
    )
      return {
        manager: 'vp',
        args: ['update', '--global', '--latest', 'dspi'],
        cwd: dirname(vpPackage),
      };
  } catch {
    throw new Error(
      'Could not verify the Vite+ global installation. Check that vp is available and uses the original Vite+ data directory.'
    );
  }
  throw new Error(
    'Could not verify the Vite+ global installation. Check that vp uses the original Vite+ data directory.'
  );
}

function isVpLayout(installed: string, vpPackage: string): boolean {
  return (
    basename(installed) === 'dspi' &&
    basename(dirname(installed)) === 'node_modules' &&
    basename(vpPackage) === 'dspi' &&
    basename(dirname(vpPackage)) === 'packages'
  );
}

async function detectGlobalManager(
  query: (command: string, args: string[]) => Promise<string>,
  matches: (root: string) => Promise<boolean>,
  bunRoot: string
): Promise<UpgradePlan | undefined> {
  if (await matches(bunRoot)) return globalPlan('bun', bunRoot);
  for (const manager of ['bun', 'pnpm', 'npm', 'yarn'] as const) {
    try {
      const rootOutput = await query(
        manager,
        manager === 'bun'
          ? ['pm', 'ls', '--global']
          : manager === 'yarn'
            ? ['global', 'dir']
            : ['root', '--global']
      );
      const root =
        manager === 'bun'
          ? rootOutput.split('\n')[0]!.replace(/ node_modules.*$/, '')
          : manager === 'yarn'
            ? rootOutput
            : dirname(rootOutput);
      if (await matches(root)) return globalPlan(manager, root);
    } catch {
      /* A manager not on PATH cannot own an update command. */
    }
  }
  return undefined;
}

function globalPlan(manager: Manager, cwd: string): UpgradePlan {
  return {
    manager,
    cwd,
    args:
      manager === 'npm'
        ? ['install', '--global', 'dspi@latest']
        : manager === 'bun'
          ? ['update', '--global', '--latest', 'dspi']
          : ['add', '--global', 'dspi@latest'],
  };
}

export async function upgradePlan(packageRoot: string, query = output): Promise<UpgradePlan> {
  const installed = await realpath(packageRoot);
  if (!installed.includes(`${sep}node_modules${sep}`))
    throw new Error(
      'Source/link installations must be updated in their checkout and rebuilt with npm run build.'
    );
  if (installed.includes(`${sep}_npx${sep}`) || installed.includes(`${sep}bunx-`))
    throw new Error(
      'Temporary installs cannot upgrade themselves. Run npx dspi@latest or bunx dspi@latest instead.'
    );
  const nodeModules = dirname(installed);
  const prefix = dirname(nodeModules);
  const installation = basename(prefix) === 'lib' ? dirname(prefix) : prefix;
  const vpPackage = dirname(installation);
  const vp = await detectVpGlobalInstall(query, vpPackage, installation, installed);
  if (vp !== undefined) return vp;
  const matches = async (root: string) => {
    try {
      return (await realpath(join(root, 'node_modules', 'dspi'))) === installed;
    } catch {
      return false;
    }
  };
  const bunRoot =
    process.env['BUN_INSTALL_GLOBAL_DIR'] ??
    join(process.env['BUN_INSTALL'] ?? join(homedir(), '.bun'), 'install', 'global');
  const global = await detectGlobalManager(query, matches, bunRoot);
  if (global !== undefined) return global;
  return resolveProjectManager(installed);
}

async function resolveProjectManager(installed: string): Promise<UpgradePlan> {
  let project = dirname(installed);
  for (let current = dirname(installed); dirname(current) !== current; current = dirname(current))
    if (basename(current) === 'node_modules') project = dirname(current);
  const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'));
  if (
    ![manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies].some(
      (group) => group && Object.hasOwn(group, 'dspi')
    )
  )
    throw new Error(
      'Could not identify the original installation. Reinstall dspi using the original package manager.'
    );
  let manager: Manager | undefined = detectManagerFromManifest(manifest);
  if (!manager) manager = await detectManagerByLockfiles(project);
  if (!manager)
    throw new Error(
      'Could not determine the original package manager from packageManager or a single lockfile.'
    );
  if (manager === 'bun')
    return { manager, args: ['update', '--latest', 'dspi'], cwd: resolve(project) };
  return { manager, args: managerArgs(manager, manifest), cwd: resolve(project) };
}

export function upgradeCommand(plan: UpgradePlan) {
  const quote = (value: string) =>
    /^[a-zA-Z0-9_./:=+@-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
  return [plan.manager, ...plan.args].map(quote).join(' ');
}

export async function upgrade(packageRoot: string) {
  const plan = await upgradePlan(packageRoot);
  process.stdout.write(`${upgradeCommand(plan)}\n`);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(plan.manager, plan.args, {
      cwd: plan.cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('exit', (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`Upgrade failed (${signal ?? `exit ${code}`}).`))
    );
  });
}
