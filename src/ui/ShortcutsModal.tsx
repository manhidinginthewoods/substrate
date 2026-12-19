/**
 * Keyboard shortcuts overlay (`?` or the Command Palette).
 */

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SHORTCUTS: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: 'Cmd/Ctrl + K', label: 'Command Palette' },
  { keys: 'Space', label: 'Pause / Resume' },
  { keys: '1 - 5', label: 'Workspaces & Shadow/Fleet drawers' },
  { keys: 'Tab', label: 'Terminal autocomplete' },
  { keys: '?', label: 'This shortcuts overlay' },
  { keys: 'Esc', label: 'Close modal' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="panel w-full max-w-md"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panel-header">
          <span>KEYBOARD SHORTCUTS</span>
          <button type="button" className="btn px-2 py-0.5" aria-label="Close shortcuts" onClick={onClose}>
            ✕
          </button>
        </div>
        <dl className="divide-y divide-hairline/60 p-2">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.keys} className="flex items-center justify-between gap-3 py-1.5">
              <dt className="text-[11px] text-slate-300">{shortcut.label}</dt>
              <dd className="pill shrink-0">{shortcut.keys}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
