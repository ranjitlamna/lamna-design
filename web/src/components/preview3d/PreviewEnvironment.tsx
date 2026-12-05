import { Component, Suspense, useLayoutEffect, type ComponentProps, type ReactNode } from 'react';
import { Environment } from '@react-three/drei';

export interface PreviewLightReadiness { status: 'loading' | 'ready' | 'failed' }

function LightMounted({ readiness }: { readiness: PreviewLightReadiness }) {
  useLayoutEffect(() => {
    readiness.status = 'ready';
    return () => { readiness.status = 'loading'; };
  }, [readiness]);
  return null;
}

class LightingBoundary extends Component<{ children: ReactNode; readiness?: PreviewLightReadiness }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    if (this.props.readiness) this.props.readiness.status = 'failed';
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Keep the scene and its direct lights available while the optional HDR loads.
export function PreviewEnvironment({ preset, readiness, ...props }: ComponentProps<typeof Environment> & { readiness?: PreviewLightReadiness }) {
  const files = preset ? `${import.meta.env.BASE_URL}lighting/${preset}.hdr` : props.files;
  return (
    <LightingBoundary key={preset} readiness={readiness}>
      <Suspense fallback={null}>
        <Environment {...props} files={files} />
        {readiness && <LightMounted readiness={readiness} />}
      </Suspense>
    </LightingBoundary>
  );
}
