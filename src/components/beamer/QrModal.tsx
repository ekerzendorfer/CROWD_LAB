import React, { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { QrCodeSvg } from '../QrCodeSvg';

interface QrModalProps {
  open: boolean;
  roomCode: string;
  joinUrl: string;
  onClose: () => void;
}

export const QrModal: React.FC<QrModalProps> = ({ open, roomCode, joinUrl, onClose }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const shortDisplayUrl = joinUrl.replace(/^https?:\/\//, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in insecure contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 sm:p-10 shadow-2xl flex flex-col items-center text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Vollbild-QR schließen"
          className="absolute top-5 right-5 inline-flex items-center justify-center w-10 h-10 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
          CROWD-LAB · Live-Beitritt per Smartphone
        </p>
        <h2
          id="qr-modal-heading"
          className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
        >
          QR-Code scannen &amp; mitmessen
        </h2>

        <div className="mt-6 p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <QrCodeSvg value={joinUrl} size={320} label={`Vollbild QR-Code für Raum ${roomCode}`} />
        </div>

        <div className="mt-6 flex flex-col items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Raum-Code</span>
          <span className="text-4xl sm:text-5xl font-mono font-bold tracking-widest text-indigo-600 dark:text-indigo-400">
            {roomCode}
          </span>
        </div>

        <div className="mt-5 w-full max-w-lg flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-2.5">
          <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
            {shortDisplayUrl}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                Kopiert
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Link kopieren
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
