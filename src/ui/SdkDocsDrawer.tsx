/**
 * SdkDocsDrawer - searchable `ctx.*` reference beside the Monaco editor.
 * Built from the authoritative sdk.d.ts text; INSERT drops a snippet into
 * the active script at the cursor.
 */

import { useMemo, useState } from 'react';
import sdkDts from '../runtime/sdk.d.ts?raw';
import { filterNamespaces, parseSdkNamespaces, snippetFor } from './sdkDocs';

export interface SdkDocsDrawerProps {
  open: boolean;
  onInsert: (snippet: string) => void;
}

export function SdkDocsDrawer({ open, onInsert }: SdkDocsDrawerProps) {
  const [query, setQuery] = useState('');
  const namespaces = useMemo(() => parseSdkNamespaces(sdkDts), []);
  const filtered = useMemo(() => filterNamespaces(namespaces, query), [namespaces, query]);

  if (!open) return null;

  return (
    <aside className="panel flex h-full w-72 shrink-0 flex-col">
      <header className="panel-header">
        <span>SDK DOCS</span>
        <span className="text-slate-600">{filtered.length} ns</span>
      </header>
      <div className="border-b border-hairline p-1.5">
        <input
          aria-label="Search SDK"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="search ctx.*…"
          className="w-full rounded-sm border border-hairline bg-obsidian px-1.5 py-1 font-mono text-[10px] text-slate-300 outline-none focus:border-phosphor/50"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {filtered.length === 0 ? <p className="hud-label p-2">no matches</p> : null}
        {filtered.map((namespace) => (
          <details key={namespace.name} open={query.trim().length > 0}>
            <summary className="cursor-pointer px-1 py-0.5 font-mono text-[10px] text-phosphor">
              {namespace.name}
            </summary>
            {namespace.members.map((member) => (
              <div
                key={`${namespace.name}.${member.name}`}
                className="flex items-start justify-between gap-1 border-b border-hairline/40 px-1 py-0.5"
              >
                <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[9px] leading-relaxed text-slate-400">
                  {member.signature}
                </code>
                <button
                  type="button"
                  className="btn shrink-0 px-1 py-0 text-[8px]"
                  onClick={() => onInsert(snippetFor(namespace.name, member))}
                >
                  INSERT
                </button>
              </div>
            ))}
          </details>
        ))}
      </div>
    </aside>
  );
}
