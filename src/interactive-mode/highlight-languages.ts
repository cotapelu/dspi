/**
 * Language rules for the streaming syntax highlighter — the per-language
 * comment/quote tables and the canonical-name lookup, split out of
 * ./stream-highlight.ts. Pure data + one lookup function.
 */

export interface QuoteRule {
  open: string;
  close: string;
  /** Escape character, if the language uses one. */
  escape?: string;
  /** The closing delimiter is escaped by doubling it (SQL, YAML). */
  doubled?: boolean;
  /** The token may continue on the next line. */
  multiline?: boolean;
}

export interface LanguageRules {
  lineComments: string[];
  blockComments: [open: string, close: string][];
  quotes: QuoteRule[];
}

/* ------------------------------------------------------------------ */
/* Language rules                                                      */
/* ------------------------------------------------------------------ */

const C_STYLE: LanguageRules = {
  lineComments: ['//'],
  blockComments: [['/*', '*/']],
  quotes: [
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'", escape: '\\' },
  ],
};

const JAVASCRIPT: LanguageRules = {
  ...C_STYLE,
  quotes: [...C_STYLE.quotes, { open: '`', close: '`', escape: '\\', multiline: true }],
};

const GO: LanguageRules = {
  lineComments: ['//'],
  blockComments: [['/*', '*/']],
  quotes: [
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'", escape: '\\' },
    { open: '`', close: '`', multiline: true },
  ],
};

const RUST: LanguageRules = {
  lineComments: ['//'],
  blockComments: [['/*', '*/']],
  // Char literals are skipped on purpose: `'a` lifetimes would otherwise be
  // mistaken for an unterminated string and hide the rest of the line.
  quotes: [{ open: '"', close: '"', escape: '\\' }],
};

const PYTHON: LanguageRules = {
  lineComments: ['#'],
  blockComments: [],
  quotes: [
    { open: '"""', close: '"""', escape: '\\', multiline: true },
    { open: "'''", close: "'''", escape: '\\', multiline: true },
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'", escape: '\\' },
  ],
};

const SHELL: LanguageRules = {
  lineComments: ['#'],
  blockComments: [],
  quotes: [
    { open: "'", close: "'", multiline: true },
    { open: '"', close: '"', escape: '\\', multiline: true },
    { open: '`', close: '`', escape: '\\', multiline: true },
  ],
};

const JSON_RULES: LanguageRules = {
  lineComments: [],
  blockComments: [],
  quotes: [{ open: '"', close: '"', escape: '\\' }],
};

const YAML: LanguageRules = {
  lineComments: ['#'],
  blockComments: [],
  quotes: [
    { open: "'", close: "'", doubled: true, multiline: true },
    { open: '"', close: '"', escape: '\\', multiline: true },
  ],
};

const TOML: LanguageRules = {
  lineComments: ['#'],
  blockComments: [],
  quotes: [
    { open: '"""', close: '"""', escape: '\\', multiline: true },
    { open: "'''", close: "'''", multiline: true },
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'" },
  ],
};

const HTML: LanguageRules = {
  lineComments: [],
  blockComments: [['<!--', '-->']],
  quotes: [
    { open: '"', close: '"' },
    { open: "'", close: "'" },
  ],
};

const CSS: LanguageRules = {
  lineComments: [],
  blockComments: [['/*', '*/']],
  quotes: [
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'", escape: '\\' },
  ],
};

const SQL: LanguageRules = {
  lineComments: ['--'],
  blockComments: [['/*', '*/']],
  quotes: [
    { open: "'", close: "'", doubled: true, multiline: true },
    { open: '"', close: '"', doubled: true, multiline: true },
  ],
};

const RUBY: LanguageRules = {
  lineComments: ['#'],
  blockComments: [],
  quotes: [
    { open: '"', close: '"', escape: '\\', multiline: true },
    { open: "'", close: "'", escape: '\\', multiline: true },
  ],
};

const LUA: LanguageRules = {
  lineComments: ['--'],
  blockComments: [['--[[', ']]']],
  quotes: [
    { open: '"', close: '"', escape: '\\' },
    { open: "'", close: "'", escape: '\\' },
  ],
};

const HASKELL: LanguageRules = {
  lineComments: ['--'],
  blockComments: [['{-', '-}']],
  quotes: [{ open: '"', close: '"', escape: '\\' }],
};

const PHP: LanguageRules = {
  lineComments: ['//', '#'],
  blockComments: [['/*', '*/']],
  quotes: [
    { open: '"', close: '"', escape: '\\', multiline: true },
    { open: "'", close: "'", escape: '\\', multiline: true },
  ],
};

const CANONICAL: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  python3: 'python',
  rs: 'rust',
  golang: 'go',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  yml: 'yaml',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  vue: 'xml',
  cs: 'csharp',
  'c#': 'csharp',
  'c++': 'cpp',
  cc: 'cpp',
  h: 'c',
  hpp: 'cpp',
  kt: 'kotlin',
  kts: 'kotlin',
  rb: 'ruby',
  hs: 'haskell',
  scss: 'css',
  less: 'css',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  psql: 'sql',
  ini: 'toml',
  conf: 'toml',
};

const LANGUAGE_RULES = new Map<string, LanguageRules>([
  ['typescript', JAVASCRIPT],
  ['javascript', JAVASCRIPT],
  ['python', PYTHON],
  ['rust', RUST],
  ['go', GO],
  ['bash', SHELL],
  ['json', JSON_RULES],
  ['yaml', YAML],
  ['toml', TOML],
  ['xml', HTML],
  ['css', CSS],
  ['sql', SQL],
  ['java', C_STYLE],
  ['c', C_STYLE],
  ['cpp', C_STYLE],
  ['csharp', C_STYLE],
  ['kotlin', C_STYLE],
  ['swift', C_STYLE],
  ['scala', C_STYLE],
  ['dart', C_STYLE],
  ['groovy', C_STYLE],
  ['objectivec', C_STYLE],
  ['ruby', RUBY],
  ['lua', LUA],
  ['haskell', HASKELL],
  ['php', PHP],
]);

export function rulesFor(language: string | undefined): LanguageRules | undefined {
  if (language === undefined) return undefined;
  const name =
    language
      .trim()
      .toLowerCase()
      .split(/[\s,;]/)[0] ?? '';
  if (name === '') return undefined;
  return LANGUAGE_RULES.get(CANONICAL[name] ?? name);
}
