/**
 * In-browser TypeScript -> JavaScript transpiler.
 *
 * Player-authored scripts are compiled with sucrase before they are handed to
 * the sandboxed runtime. Only the TypeScript syntax layer is removed here -
 * no module rewriting, no JSX - so the emitted code stays close to the source
 * the author wrote. Compilation never throws: failures come back as
 * diagnostics with a best-effort source position.
 */
import { transform } from 'sucrase';

export interface CompileDiagnostic {
  message: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
}

export interface CompileResult {
  ok: boolean;
  js: string;
  diagnostics: CompileDiagnostic[];
}

interface SourcePosition {
  line: number;
  column: number;
}

/** Sucrase appends ` (line:column)` to parser error messages. */
const LOCATION_SUFFIX = /\s*\((\d+):(\d+)\)\s*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (isRecord(error) && typeof error['message'] === 'string') return error['message'];
  return 'Unknown compilation error';
}

/** Pull a position off the thrown value: sucrase sets `loc`, some errors set `lineNumber`. */
function positionOf(error: unknown): SourcePosition | null {
  if (!isRecord(error)) return null;

  const loc = error['loc'];
  if (isRecord(loc)) {
    const line = loc['line'];
    const column = loc['column'];
    if (typeof line === 'number' && typeof column === 'number') {
      return { line, column };
    }
  }

  const lineNumber = error['lineNumber'];
  if (typeof lineNumber === 'number') {
    const column = error['column'] ?? error['columnNumber'];
    return { line: lineNumber, column: typeof column === 'number' ? column : 0 };
  }

  return null;
}

function toDiagnostic(error: unknown): CompileDiagnostic {
  const raw = messageOf(error);
  const match = LOCATION_SUFFIX.exec(raw);
  const message = (match ? raw.slice(0, match.index) : raw).trim();
  const position = positionOf(error);

  const line = position?.line ?? (match ? Number(match[1]) : 1);
  const column = position?.column ?? (match ? Number(match[2]) : 0);

  return {
    message: message.length > 0 ? message : 'Unknown compilation error',
    line,
    column,
    severity: 'error',
  };
}

export function compileScript(source: string, fileName?: string): CompileResult {
  if (source.trim().length === 0) {
    return { ok: true, js: '', diagnostics: [] };
  }

  try {
    const { code } = transform(source, {
      transforms: ['typescript'],
      filePath: fileName,
    });
    return { ok: true, js: code, diagnostics: [] };
  } catch (error) {
    return { ok: false, js: '', diagnostics: [toDiagnostic(error)] };
  }
}
