import React from 'react';

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
}

export class TabErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="text-center py-16 px-6">
          <p className="text-sm text-muted-foreground font-medium">
            Une erreur est survenue dans cette section.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
