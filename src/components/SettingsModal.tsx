import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { normalizeFirebaseUrl } from '../utils/firebaseRest';

interface SettingsModalProps {
  open: boolean;
  firebaseUrl: string;
  defaultFirebaseUrl: string;
  localDemoMode: boolean;
  onSave: (nextUrl: string, nextLocalDemo: boolean) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  firebaseUrl,
  defaultFirebaseUrl,
  localDemoMode,
  onSave,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState(firebaseUrl);
  const [demoInput, setDemoInput] = useState(localDemoMode);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeFirebaseUrl(urlInput);
    if (!demoInput && !/^https:\/\/[a-z0-9.-]+$/i.test(cleaned)) {
      setError('Bitte eine gültige HTTPS-URL der Firebase Realtime Database angeben.');
      return;
    }
    setError(null);
    onSave(cleaned || defaultFirebaseUrl, demoInput);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="settings-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Verbindungs-Einstellungen
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Einstellungen schließen"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <label
              htmlFor="firebase-url-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Firebase Realtime Database URL (REST &amp; SSE)
            </label>
            <input
              id="firebase-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setError(null);
              }}
              placeholder={defaultFirebaseUrl}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {error && <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Standard aus crowd_lab_db.json</span>
              <button
                type="button"
                onClick={() => {
                  setUrlInput(defaultFirebaseUrl);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Standard wiederherstellen
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={demoInput}
                onChange={(e) => setDemoInput(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div>
                <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                  Lokal-Demo-Modus erzwingen (ohne Netzwerk)
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Deaktiviert Firebase-Anfragen vollständig. Ideal zum Üben oder bei fehlendem Saal-WLAN mit dem Demo-Schwarm.
                </span>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
