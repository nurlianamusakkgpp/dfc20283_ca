import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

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
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="bg-gray-100 min-h-screen flex items-center justify-center px-4 py-12">
          <div className="max-w-lg w-full rounded-lg bg-white p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                <AlertCircle className="h-6 w-6" strokeWidth={2.25} />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-gray-900">
                  Something went wrong
                </h1>
                <p className="text-sm text-gray-600">
                  Unable to complete the database operation.
                </p>
              </div>
            </div>

            <div className="rounded-md bg-gray-100 px-4 py-3 text-sm font-mono text-gray-800 break-words">
              {this.state.message}
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-6 text-sm font-bold text-white hover:bg-blue-700 transition-colors duration-150"
            >
              <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              <span>Reload Portal</span>
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
