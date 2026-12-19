/**
 * Monaco script IDE.
 *
 * Wires the local `monaco-editor` package into `@monaco-editor/react` (no CDN),
 * configures the Vite worker entry points, and injects the SUBSTRATE SDK
 * declaration file so `ctx.*` gets real IntelliSense. The theme data and the
 * path→language mapping live in `monacoConfig.ts`, which stays monaco-free and
 * therefore testable in Node.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Editor, loader } from '@monaco-editor/react';
import type { OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import {
  ScriptTarget,
  typescriptDefaults,
} from 'monaco-editor/languages/features/typescript/register';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import sdkDts from '../runtime/sdk.d.ts?raw';
import { SNIPPETS } from '../runtime/snippets';
import { useSubstrate } from './store';
import { SdkDocsDrawer } from './SdkDocsDrawer';
import { ScriptProfilerTab } from './ScriptProfilerTab';
import { buildUrlState, copyText, encodeScriptShare } from './urlState';
import { unifiedDiff } from './diff';
import type { DiffLine } from './diff';
import {
  SUBSTRATE_MONACO_THEME,
  SUBSTRATE_THEME_COLORS,
  SUBSTRATE_THEME_RULES,
  languageForPath,
} from './monacoConfig';

loader.config({ monaco });

(self as unknown as { MonacoEnvironment: { getWorker(id: string, label: string): Worker } }).MonacoEnvironment = {
  getWorker: (_id, label) =>
    label === 'typescript' || label === 'javascript' ? new tsWorker() : new editorWorker(),
};

export function MonacoDeck(): ReactElement {
  const vfs = useSubstrate((state) => state.vfs);
  const revision = useSubstrate((state) => state.revision);
  const writeScript = useSubstrate((state) => state.writeScript);
  const reloadScripts = useSubstrate((state) => state.reloadScripts);
  const activeScriptPath = useSubstrate((state) => state.activeScriptPath);
  const scriptErrors = useSubstrate((state) => state.scriptErrors);

  const files = useMemo(
    () => vfs.list('/scripts/').filter((path) => path.endsWith('.ts')),
    [vfs, revision],
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const activePath = selectedPath !== null && files.includes(selectedPath) ? selectedPath : (files[0] ?? null);
  const [buffer, setBuffer] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [deckTab, setDeckTab] = useState<'editor' | 'profiler' | 'history'>('editor');
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    if (activePath === null) {
      setBuffer('');
      setDirty(false);
      return;
    }
    setBuffer(vfs.read(activePath) ?? '');
    setDirty(false);
  }, [activePath, vfs]);

  // The command palette can focus a specific script.
  useEffect(() => {
    if (activeScriptPath && files.includes(activeScriptPath)) setSelectedPath(activeScriptPath);
  }, [activeScriptPath, files]);

  const handleMount: OnMount = useCallback((editor, monacoApi) => {
    editorRef.current = editor;
    monacoApi.editor.defineTheme(SUBSTRATE_MONACO_THEME, {
      base: 'vs-dark',
      inherit: true,
      rules: SUBSTRATE_THEME_RULES,
      colors: SUBSTRATE_THEME_COLORS,
    });
    monacoApi.editor.setTheme(SUBSTRATE_MONACO_THEME);

    typescriptDefaults.setCompilerOptions({
      // The TS service bundled with this monaco build has no ES2022 enum member;
      // ESNext is the newest target it understands and covers ES2022 syntax.
      target: ScriptTarget.ESNext,
      strict: true,
      noEmit: true,
      allowNonTsExtensions: true,
    });
    // Make the sandbox SDK ambient declarations visible to every script model.
    typescriptDefaults.addExtraLib(sdkDts, 'file:///substrate/sdk.d.ts');
  }, []);

  const handleSave = useCallback(async () => {
    if (activePath === null || !dirty || saving) return;
    setSaving(true);
    try {
      writeScript(activePath, buffer);
      await reloadScripts('manual', `save ${activePath}`);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }, [activePath, buffer, dirty, saving, writeScript, reloadScripts]);

  const loadSnippet = useCallback(
    async (id: string): Promise<void> => {
      const snippet = SNIPPETS.find((s) => s.id === id);
      if (!snippet) return;
      writeScript(snippet.path, snippet.source);
      setSelectedPath(snippet.path);
      await reloadScripts('snippet', snippet.name);
    },
    [writeScript, reloadScripts],
  );

  const insertSnippet = useCallback((snippet: string) => {
    const editor = editorRef.current;
    const position = editor?.getPosition();
    if (!editor || !position) return;
    editor.executeEdits('sdk-docs', [
      {
        range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column),
        text: snippet,
        forceMoveMarkers: true,
      },
    ]);
    editor.focus();
  }, []);

  const activeErrors =
    activePath === null ? [] : scriptErrors.filter((error) => error.includes(activePath));

  const exportScript = useCallback(() => {
    if (activePath === null) return;
    const blob = new Blob([buffer], { type: 'text/typescript' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = activePath.split('/').pop() ?? 'script.ts';
    anchor.click();
    URL.revokeObjectURL(url);
  }, [activePath, buffer]);

  const importScript = useCallback(
    async (file: File): Promise<void> => {
      const text = await file.text();
      const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const path = `/scripts/${safeName.endsWith('.ts') ? safeName : `${safeName}.ts`}`;
      writeScript(path, text);
      setSelectedPath(path);
      await reloadScripts('manual', `import ${file.name}`);
    },
    [writeScript, reloadScripts],
  );

  const shareScript = useCallback(async (): Promise<void> => {
    if (activePath === null) return;
    if (encodeScriptShare({ path: activePath, content: buffer }) === null) {
      setShareStatus('script too large · 16KB max');
      return;
    }
    const state = useSubstrate.getState();
    const url = buildUrlState({
      seed: state.rootSeed,
      activeCrisis: state.activeCrisis,
      forgeVectors: state.forgeVectors,
      ledgerTokens: state.world.ledger.targetTokens,
      script: { path: activePath, content: buffer },
    });
    const ok = await copyText(url);
    setShareStatus(ok ? 'COPIED' : 'COPY FAILED');
    window.setTimeout(() => setShareStatus(null), 1_600);
  }, [activePath, buffer]);

  return (
    <div className="panel flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <span>Script IDE</span>
        <span className="pill text-phosphor">SDK LOADED</span>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-hairline px-2 py-1">
        <button
          type="button"
          aria-pressed={deckTab === 'editor'}
          className={`btn shrink-0 px-2 py-0.5 text-[9px] ${deckTab === 'editor' ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setDeckTab('editor')}
        >
          EDITOR
        </button>
        <button
          type="button"
          aria-pressed={deckTab === 'profiler'}
          className={`btn shrink-0 px-2 py-0.5 text-[9px] ${deckTab === 'profiler' ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setDeckTab('profiler')}
        >
          PROFILER & LOGS
        </button>
        <button
          type="button"
          aria-pressed={deckTab === 'history'}
          className={`btn shrink-0 px-2 py-0.5 text-[9px] ${deckTab === 'history' ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setDeckTab('history')}
        >
          HISTORY
        </button>
        <select
          aria-label="Load snippet"          value=""
          onChange={(event) => {
            const id = event.target.value;
            if (id) void loadSnippet(id);
          }}
          className="shrink-0 rounded-sm border border-hairline bg-slate-raised px-1 py-0.5 text-[10px] text-slate-300"
        >
          <option value="">SNIPPETS</option>
          {SNIPPETS.map((snippet) => (
            <option key={snippet.id} value={snippet.id}>
              {snippet.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`btn shrink-0 px-2 py-0.5 text-[9px] ${docsOpen ? 'border-phosphor/60 text-phosphor' : ''}`}
          onClick={() => setDocsOpen((value) => !value)}
        >
          SDK DOCS
        </button>
        <button type="button" className="btn shrink-0 px-2 py-0.5 text-[9px]" onClick={exportScript}>
          EXPORT .TS
        </button>
        <button
          type="button"
          className="btn shrink-0 px-2 py-0.5 text-[9px]"
          onClick={() => importRef.current?.click()}
        >
          IMPORT .TS
        </button>
        <button type="button" className="btn shrink-0 px-2 py-0.5 text-[9px]" onClick={() => void shareScript()}>
          {shareStatus ?? 'SHARE SCRIPT'}
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".ts,text/typescript"
          aria-label="Import script file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importScript(file);
            event.target.value = '';
          }}
        />
        {files.map((path) => {
          const label = path.slice(path.lastIndexOf('/') + 1);
          const active = path === activePath;
          return (
            <button
              key={path}
              type="button"
              onClick={() => setSelectedPath(path)}
              className={`shrink-0 rounded-sm border px-2 py-0.5 text-[10px] tracking-wide ${
                active
                  ? 'border-phosphor/50 bg-phosphor/10 text-phosphor'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
              {active && dirty ? <span className="ml-1 text-amber">●</span> : null}
            </button>
          );
        })}
        <span className="ml-auto shrink-0 pl-2 text-[10px] text-slate-500">{activePath ?? 'no scripts'}</span>
      </div>

      <div className="flex min-h-0 flex-1">
        {deckTab === 'editor' ? <SdkDocsDrawer open={docsOpen} onInsert={insertSnippet} /> : null}
        <div className="min-h-0 min-w-0 flex-1">
          {deckTab === 'history' ? (
            <DeployHistoryTab />
          ) : deckTab === 'profiler' ? (
            <ScriptProfilerTab />
          ) : activePath !== null ? (
          <Editor
            height="100%"
            path={activePath}
            language={languageForPath(activePath)}
            theme={SUBSTRATE_MONACO_THEME}
            value={buffer}
            onChange={(value) => {
              const next = value ?? '';
              setBuffer(next);
              setDirty(next !== (vfs.read(activePath) ?? ''));
            }}
            onMount={handleMount}
            options={{
              fontFamily: '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              smoothScrolling: true,
              renderLineHighlight: 'all',
              padding: { top: 8, bottom: 8 },
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">VFS is empty</div>
        )}
        </div>
      </div>

      {activeErrors.length > 0 ? (
        <div role="alert" className="border-t border-crimson/50 bg-crimson/10 px-2 py-1 text-[10px] text-crimson">
          {activeErrors.slice(-3).map((error, index) => (
            <div key={index} className="truncate" title={error}>
              {error}
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-hairline px-2 py-1">
        <span className="text-[10px] text-slate-500">{dirty ? 'unsaved changes' : 'synced'}</span>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void handleSave()}
          disabled={!dirty || saving}
        >
          {saving ? 'SAVING…' : 'SAVE'}
        </button>
      </div>
    </div>
  );
}

function DiffView({
  prior,
  current,
}: {
  prior: Record<string, string>;
  current: Record<string, string>;
}) {
  const paths = [...new Set([...Object.keys(prior), ...Object.keys(current)])].sort();
  const blocks: Array<{ path: string; lines: DiffLine[] }> = [];
  for (const path of paths) {
    const before = prior[path] ?? '';
    const after = current[path] ?? '';
    if (before === after) continue;
    blocks.push({ path, lines: unifiedDiff(before, after).lines });
  }
  if (blocks.length === 0) {
    return <p className="mt-1 text-[9px] text-slate-600">identical to the current repo</p>;
  }
  return (
    <div className="mt-1 max-h-60 overflow-auto border-t border-hairline pt-1 font-mono text-[9px] leading-relaxed">
      {blocks.slice(0, 6).map((block) => (
        <div key={block.path}>
          <div className="text-slate-500">{block.path}</div>
          {block.lines.slice(0, 120).map((line, index) => (
            <div
              key={index}
              className={
                line.kind === 'add'
                  ? 'text-emerald/90'
                  : line.kind === 'remove'
                    ? 'text-crimson/90'
                    : 'text-slate-600'
              }
            >
              {`${line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}${line.text}`}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function DeployHistoryTab() {
  const history = useSubstrate((state) => state.deployHistory);
  const vfs = useSubstrate((state) => state.vfs);
  const rollbackTo = useSubstrate((state) => state.rollbackTo);
  const [openId, setOpenId] = useState<number | null>(null);
  const current = vfs.snapshot();

  return (
    <div className="h-full overflow-y-auto p-2">
      <div className="hud-label mb-1">DEPLOY HISTORY · LAST 10</div>
      {history.length === 0 ? (
        <p className="text-[10px] text-slate-500">no deploys recorded yet</p>
      ) : null}
      {history.map((entry) => {
        const expanded = openId === entry.id;
        return (
          <div key={entry.id} className="mb-1 rounded-sm border border-hairline p-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <span className="text-slate-300">#{entry.id}</span>
              <span className="pill">{entry.source}</span>
              <span className="max-w-[240px] truncate text-slate-500">{entry.label}</span>
              <span className="ml-auto text-slate-600">t{entry.tick}</span>
              <button
                type="button"
                className="btn px-1.5 py-0 text-[8px]"
                onClick={() => setOpenId(expanded ? null : entry.id)}
              >
                {expanded ? 'HIDE DIFF' : 'DIFF'}
              </button>
              <button
                type="button"
                className="btn btn-danger px-1.5 py-0 text-[8px]"
                onClick={() => void rollbackTo(entry.id)}
              >
                ROLLBACK
              </button>
            </div>
            {expanded ? <DiffView prior={entry.scripts} current={current} /> : null}
          </div>
        );
      })}
    </div>
  );
}
