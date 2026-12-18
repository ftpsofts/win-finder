import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PluginErrorBoundary } from './PluginErrorBoundary';

function ExplodingPlugin(): React.ReactElement {
  throw new Error('boom from broken plugin');
}

describe('PluginErrorBoundary', () => {
  it('isolates crashing plugin components without crashing the host tree', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <div data-testid="host-alive">Host Alive</div>
        <PluginErrorBoundary pluginId="bad-plugin" onDisable={() => {}}>
          <ExplodingPlugin />
        </PluginErrorBoundary>
      </div>,
    );
    expect(screen.getByTestId('host-alive')).toBeInTheDocument();
    expect(screen.getByTestId('plugin-error-bad-plugin')).toBeInTheDocument();
    expect(screen.getByText(/boom from broken plugin/)).toBeInTheDocument();
    spy.mockRestore();
  });
});
