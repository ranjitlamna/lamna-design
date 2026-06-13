import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { getPreviewCameraPoseOrNull } from '../../lib/previewCameraBookmark';
import { useDesignPresence } from './DesignPresenceContext';

/** Broadcast 3D camera pose to presence peers (T7.4 follow-user). */
export function PresenceCameraPublisher() {
  const { sendCamera } = useDesignPresence();
  const lastSent = useRef(0);

  useFrame(() => {
    const now = performance.now();
    if (now - lastSent.current < 400) return;
    const pose = getPreviewCameraPoseOrNull();
    if (!pose) return;
    lastSent.current = now;
    sendCamera({
      position: pose.position,
      target: pose.target,
      fov: pose.fov,
    });
  });

  return null;
}

/** Apply followed peer camera when user clicks avatar in PresenceBadge. */
export function useFollowCameraListener() {
  useEffect(() => {
    const onFollow = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as {
        position?: [number, number, number];
        target?: [number, number, number];
        fov?: number;
      };
      if (!detail?.position || !detail?.target) return;
      window.dispatchEvent(
        new CustomEvent('lamna-apply-camera-bookmark', {
          detail: {
            id: 'follow',
            name: 'Follow',
            position: detail.position,
            target: detail.target,
            fov: detail.fov ?? 45,
          },
        })
      );
    };
    window.addEventListener('lamna-follow-peer-camera', onFollow);
    return () => window.removeEventListener('lamna-follow-peer-camera', onFollow);
  }, []);
}
