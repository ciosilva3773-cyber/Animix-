import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Animix ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090909] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#171717] border border-white/10 p-7 text-center space-y-4">
            <div
              className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center font-black text-xl text-white"
              style={{ backgroundColor: '#E52338' }}
            >
              A
            </div>
            <h1 className="font-display text-[20px] font-bold">Algo deu errado</h1>
            <p className="text-[13px] text-[#A3A3A8] leading-relaxed">
              Não foi possível concluir a sincronização ou renderização desta tela.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-xl text-[13.5px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: '#E52338' }}
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
