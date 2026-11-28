import { Component, Suspense, type ComponentProps, type ReactNode } from 'react';
import { Environment } from '@react-three/drei';

class LightingBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Keep the scene and its direct lights available while the optional HDR loads.
export function PreviewEnvironment({ preset, ...props }: ComponentProps<typeof Environment>) {
  const files = preset ? `${import.meta.env.BASE_URL}lighting/${preset}.hdr` : props.files;
  return (
    <LightingBoundary key={preset}>
      <Suspense fallback={null}><Environment {...props} files={files} /></Suspense>
    </LightingBoundary>
  );
}
