import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Colors } from '@/constants/theme';

// Dotted Earth on the app canvas, 12 s seamless loop, rendered by scripts/render_globe_video.py.
const GLOBE_VIDEO = require('@/assets/video/globe-window.mp4');

const WIDTH = 176;
const HEIGHT = 216;
const FRAME = 7;

/**
 * An airplane window looking down at a slowly turning dotted globe while the reel is analysed.
 * Decorative only: the status text below carries the meaning for screen readers.
 */
export function GlobeWindow() {
  const reduced = useReducedMotion();
  const player = useVideoPlayer(GLOBE_VIDEO, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers'; // never pause the user's music
  });

  // After mount, not in the setup callback: on web, play() only reaches already-mounted views.
  // Reduced motion: the window shows a still Earth instead of a turning one.
  useEffect(() => {
    if (reduced) player.pause();
    else player.play();
  }, [player, reduced]);

  return (
    <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.window}>
        <VideoView
          player={player}
          style={styles.video}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          // TextureView so the video is clipped to the rounded window on Android.
          surfaceType="textureView"
          pointerEvents="none"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The cabin-wall bezel around the glass.
  frame: {
    width: WIDTH + FRAME * 2,
    height: HEIGHT + FRAME * 2,
    padding: FRAME - 1,
    borderRadius: 84 + FRAME,
    backgroundColor: 'rgba(251, 244, 227, 0.07)',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  // Explicit size, not absoluteFill: a web <video> ignores edge offsets and keeps its intrinsic size.
  video: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  window: {
    flex: 1,
    borderRadius: 84,
    overflow: 'hidden',
    // Same colour the video is rendered on, so there is no flash before the first frame.
    backgroundColor: Colors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.6)',
  },
});

export default GlobeWindow;
