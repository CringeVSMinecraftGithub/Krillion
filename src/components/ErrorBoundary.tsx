import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error): void {
    console.error('Unerwarteter UI-Fehler:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050814] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#0B1022] border border-slate-800 p-7 flex flex-col items-center text-center gap-4">
            <h1 className="text-2xl font-extrabold text-slate-50">Etwas ist schiefgelaufen</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Die Ansicht konnte nicht korrekt geladen werden. Dein laufender Raum bleibt gespeichert
              – lade die Seite einfach kurz neu.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00F5D4] hover:bg-cyan-300 text-slate-950 font-extrabold text-sm transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Neu laden</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
