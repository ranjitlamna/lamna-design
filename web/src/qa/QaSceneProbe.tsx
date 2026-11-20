import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { installLamnaQaInspector, registerQaCanvas, unregisterQaCanvas, recordFrameSample } from './installInspector';

export function QaSceneProbe({ canvasId }: { canvasId: string }) {
  const { scene, gl, camera } = useThree();

  useEffect(() => {
    if (import.meta.env.VITE_QA_INSPECTOR !== '1') return;
    installLamnaQaInspector();
    registerQaCanvas(canvasId, scene, gl, camera);
    return () => unregisterQaCanvas(canvasId);
  }, [canvasId, scene, gl, camera]);

  useFrame((_, delta) => {
    if (import.meta.env.VITE_QA_INSPECTOR !== '1') return;
    recordFrameSample(delta * 1000);
  });

  return null;
}
