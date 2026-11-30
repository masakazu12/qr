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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '予期しないエラーが発生しました。',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E4E6EA] rounded-xl p-8">
            <h1 className="text-lg font-semibold text-[#111827]">画面の表示中に問題が発生しました</h1>
            <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
              権限不足または通信エラーが発生した可能性があります。再読み込みまたはログイン状態をご確認ください。
            </p>
            <pre className="mt-4 p-3 bg-[#F4F5F7] rounded-lg text-xs font-mono text-[#374151] overflow-x-auto max-h-40">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-4 py-2 text-sm font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] transition-colors"
            >
              画面を再読み込み
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
