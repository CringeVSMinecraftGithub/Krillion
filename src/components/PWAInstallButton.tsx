import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { canPromptNative, canShowIosGuide, promptInstall } = usePWAInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (!canPromptNative && !canShowIosGuide) return null;

  const handleClick = async () => {
    if (canPromptNative) {
      await promptInstall();
    } else if (canShowIosGuide) {
      setShowIosModal(true);
    }
  };

  return (
    <>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0B1022]/85 border border-slate-800 hover:border-[#00F5D4]/50 text-xs font-semibold text-slate-300 hover:text-[#00F5D4] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Als App installieren</span>
        </button>
      </div>

      {showIosModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowIosModal(false)}
        >
          <div
            className="max-w-sm w-full rounded-2xl bg-[#0B1022] border border-slate-700 p-5 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="ios-install-title" className="text-base font-bold text-slate-50">
                KrillTiefe installieren
              </h2>
              <button
                type="button"
                aria-label="Schließen"
                onClick={() => setShowIosModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tippe in Safari unten auf das <strong className="text-slate-100">Teilen</strong>-Symbol
              und wähle anschließend <strong className="text-slate-100">Zum Home-Bildschirm</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIosModal(false)}
              className="self-end px-4 py-2 rounded-xl bg-[#00F5D4] text-slate-950 font-extrabold text-xs"
            >
              Verstanden
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { isOffline } = usePWAInstall();
  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-amber-950/95 border border-amber-500/45 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-sm"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span>Offline – verbinde erneut...</span>
    </div>
  );
};
