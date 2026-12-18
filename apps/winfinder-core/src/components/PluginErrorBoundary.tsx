import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  pluginId: string;
  onDisable?: () => void;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class PluginErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Plugin render failed' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid={`plugin-error-${this.props.pluginId}`}
          className="p-4 flex flex-col gap-2 text-xs"
          style={{
            background: 'var(--wf-bg-surface)',
            border: '1px solid var(--wf-danger)',
            borderRadius: 'var(--wf-radius-panel)',
            color: 'var(--wf-text-primary)',
          }}
        >
          <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--wf-danger)' }}>
            <AlertTriangle size={15} />
            <span>Plugin &ldquo;{this.props.pluginId}&rdquo; crashed (isolated safely)</span>
          </div>
          <div style={{ color: 'var(--wf-text-secondary)' }}>{this.state.message}</div>
          {this.props.onDisable && (
            <button
              type="button"
              onClick={this.props.onDisable}
              className="self-start px-2.5 py-1 text-xs border-none cursor-pointer"
              style={{
                background: 'var(--wf-danger)',
                color: '#FFFFFF',
                borderRadius: 'var(--wf-radius-control)',
              }}
            >
              Disable Plugin
            </button>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
