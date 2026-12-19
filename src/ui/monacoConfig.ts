/**
 * Monaco theme constants and pure helpers.
 *
 * This module deliberately imports nothing from `monaco-editor`: every value
 * here is plain data or a pure function, so it can be unit-tested in Node or
 * jsdom without booting the editor, its workers, or its TypeScript service.
 */

export const SUBSTRATE_MONACO_THEME = 'substrate-obsidian';

export const SUBSTRATE_THEME_RULES: Array<{ token: string; foreground: string; fontStyle?: string }> = [
  { token: 'comment', foreground: '#475569', fontStyle: 'italic' },
  { token: 'keyword', foreground: '#22d3ee' },
  { token: 'string', foreground: '#10b981' },
  { token: 'number', foreground: '#f59e0b' },
  { token: 'type', foreground: '#818cf8' },
  { token: 'identifier', foreground: '#e2e8f0' },
  { token: 'delimiter', foreground: '#64748b' },
];

export const SUBSTRATE_THEME_COLORS: Record<string, string> = {
  'editor.background': '#06080b',
  'editor.foreground': '#cbd5e1',
  'editorLineNumber.foreground': '#334155',
  'editorCursor.foreground': '#22d3ee',
  'editor.selectionBackground': '#164e63aa',
  'editor.lineHighlightBackground': '#0d1117',
};

const TYPESCRIPT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const JSON_EXTENSIONS = new Set(['.json', '.jsonc']);
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdx']);

/** Pick the Monaco language id for a path, ignoring any query/hash suffix. */
export function languageForPath(path: string): 'typescript' | 'json' | 'markdown' | 'plaintext' {
  const clean = path.split('?')[0]?.split('#')[0] ?? '';
  const basename = clean.slice(clean.lastIndexOf('/') + 1).toLowerCase();
  const dot = basename.lastIndexOf('.');
  const extension = dot >= 0 ? basename.slice(dot) : '';
  if (TYPESCRIPT_EXTENSIONS.has(extension)) return 'typescript';
  if (JSON_EXTENSIONS.has(extension)) return 'json';
  if (MARKDOWN_EXTENSIONS.has(extension)) return 'markdown';
  return 'plaintext';
}
