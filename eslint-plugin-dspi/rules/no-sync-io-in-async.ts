import type { Rule, VisitorObject } from 'oxlint/plugins-dev';

const SYNC_IO_METHODS = new Set([
  // fs
  'readFileSync',
  'writeFileSync',
  'appendFileSync',
  'copyFileSync',
  'mkdirSync',
  'rmdirSync',
  'readdirSync',
  'statSync',
  'lstatSync',
  'existsSync',
  'accessSync',
  'chmodSync',
  'chownSync',
  'utimesSync',
  'linkSync',
  'symlinkSync',
  'readlinkSync',
  'realpathSync',
  'renameSync',
  'truncateSync',
  'ftruncateSync',
  'futimesSync',
  'fchmodSync',
  'fchownSync',
  'fsyncSync',
  'fdatasyncSync',
  'openSync',
  'closeSync',
  'readSync',
  'writeSync',
  // child_process
  'execSync',
  'spawnSync',
  'execFileSync',
  // crypto
  'randomBytes',
  'randomFillSync',
  'pbkdf2Sync',
  'scryptSync',
  // zlib
  'deflateSync',
  'inflateSync',
  'gzipSync',
  'gunzipSync',
  'deflateRawSync',
  'inflateRawSync',
  // os
  'cpus',
  'networkInterfaces',
]);

function isInAsyncContext(node) {
  let current = node.parent;
  while (current) {
    if (
      current.type === 'ArrowFunctionExpression' ||
      current.type === 'FunctionExpression' ||
      current.type === 'FunctionDeclaration'
    ) {
      if (current.async) return true;
      const parent = current.parent;
      if (parent && parent.type === 'CallExpression') {
        const callee = parent.callee;
        if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
          if (['then', 'catch', 'finally'].includes(callee.property.name)) return true;
        }
      }
    }
    if (current.type === 'AwaitExpression') return true;
    current = current.parent;
  }
  return false;
}

const asyncAlternatives = {
  readFileSync: 'readFile',
  writeFileSync: 'writeFile',
  appendFileSync: 'appendFile',
  copyFileSync: 'copyFile',
  mkdirSync: 'mkdir',
  rmdirSync: 'rmdir',
  readdirSync: 'readdir',
  statSync: 'stat',
  lstatSync: 'lstat',
  existsSync: 'access (with constants.F_OK)',
  accessSync: 'access',
  chmodSync: 'chmod',
  chownSync: 'chown',
  utimesSync: 'utimes',
  linkSync: 'link',
  symlinkSync: 'symlink',
  readlinkSync: 'readlink',
  realpathSync: 'realpath',
  renameSync: 'rename',
  truncateSync: 'truncate',
  ftruncateSync: 'ftruncate',
  futimesSync: 'futimes',
  fchmodSync: 'fchmod',
  fchownSync: 'fchown',
  fsyncSync: 'fsync',
  fdatasyncSync: 'fdatasync',
  openSync: 'open',
  closeSync: 'close',
  readSync: 'read',
  writeSync: 'write',
  execSync: 'exec',
  spawnSync: 'spawn',
  execFileSync: 'execFile',
  randomBytes: 'randomBytes (already async)',
  randomFillSync: 'randomFill',
  pbkdf2Sync: 'pbkdf2',
  scryptSync: 'scrypt',
  deflateSync: 'deflate',
  inflateSync: 'inflate',
  gzipSync: 'gzip',
  gunzipSync: 'gunzip',
  deflateRawSync: 'deflateRaw',
  inflateRawSync: 'inflateRaw',
};

const rule: Rule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow synchronous I/O operations in async contexts',
      recommended: true,
    },
    schema: [],
    messages: {
      syncIoInAsync:
        'Synchronous I/O "{{method}}" blocks the event loop. Use the async alternative (e.g., {{asyncAlternative}}) or move to a worker thread.',
    },
  },
  create(context): VisitorObject {
    return {
      CallExpression(node) {
        const callee = node.callee;
        // Both call shapes block the event loop: `fs.readFileSync(f)` and the
        // destructured/imported bare binding `readFileSync(f)`.
        const methodName =
          callee.type === 'MemberExpression' && callee.property.type === 'Identifier'
            ? callee.property.name
            : callee.type === 'Identifier'
              ? callee.name
              : undefined;
        if (methodName === undefined || !SYNC_IO_METHODS.has(methodName)) return;

        const filename = context.filename;
        if (filename.includes('/test/') || filename.includes('/scripts/')) return;

        if (!isInAsyncContext(node)) return;

        const asyncAlt = asyncAlternatives[methodName] || 'the async equivalent';

        context.report({
          node,
          messageId: 'syncIoInAsync',
          data: { method: methodName, asyncAlternative: asyncAlt },
        });
      },
    };
  },
};

export default rule;
