import React, { lazy } from 'react';
import { BrainFallbackVisual } from './BrainFallbackVisual';

export type BrainStagePhase = 'intro' | 'transitioning' | 'hero';

export interface BrainstineBrainCanvasProps {
  phase: BrainStagePhase;
  className?: string;
  interactive?: boolean;
  onCanvasReady?: () => void;
}

function BrainCanvasFallback({ className = '' }: BrainstineBrainCanvasProps) {
  return <BrainFallbackVisual className={className} />;
}

async function importBrainCanvasWithRetry(): Promise<{
  default: React.ComponentType<BrainstineBrainCanvasProps>;
}> {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await import('./BrainstineBrainCanvas');
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }
  }
  return { default: BrainCanvasFallback };
}

export const LazyBrainstineBrainCanvas = lazy(importBrainCanvasWithRetry);

export class CanvasErrorBoundary extends React.Component<
  {
    children: React.ReactNode;
    fallback?: React.ReactNode;
    onError?: () => void;
  },
  { hasError: boolean }
> {
  constructor(props: {
    children: React.ReactNode;
    fallback?: React.ReactNode;
    onError?: () => void;
  }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
