import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Colors, Fonts } from '@/constants/theme';

// Same image, size and background as the native splash (app.json), so the handoff has no visible jump.
const mark = require('@/assets/images/splash-icon.png');
const MARK_SIZE = 200;
const NATIVE_SPLASH_BG = '#0C0C0C';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

interface LaunchScreenProps {
  onFinish: () => void;
}

/**
 * Brand reveal that continues the native splash: the mark lifts and shrinks,
 * the VAMO wordmark rises in, a red route line draws under it, the tagline fades in,
 * then the whole layer fades into the app. ~1.9s total (the old video was ~10s).
 */
export function LaunchScreen({ onFinish }: LaunchScreenProps) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);
  const word = useSharedValue(0);
  const line = useSharedValue(0);
  const tag = useSharedValue(0);
  const layer = useSharedValue(1);
  // Ref so a parent re-render (inline onFinish) never restarts the animation.
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const startedRef = useRef(false);

  // Runs once the mark has decoded, so the first frame we show matches the native splash exactly.
  const start = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    SplashScreen.hideAsync().catch(() => {
      // Already hidden or unavailable (web)
    });

    const callFinish = () => onFinishRef.current();
    const finish = (done?: boolean) => {
      'worklet';
      if (done) scheduleOnRN(callFinish);
    };

    if (reduced) {
      // Reduced motion: no lift or slide, just the brand fading in and out.
      lift.set(1);
      line.set(1);
      word.set(withTiming(1, { duration: 300, easing: EASE_OUT }));
      tag.set(withTiming(1, { duration: 300, easing: EASE_OUT }));
      layer.set(withDelay(1100, withTiming(0, { duration: 250, easing: EASE_OUT }, finish)));
      return;
    }

    lift.set(withDelay(150, withTiming(1, { duration: 550, easing: EASE_IN_OUT })));
    word.set(withDelay(420, withTiming(1, { duration: 450, easing: EASE_OUT })));
    line.set(withDelay(600, withTiming(1, { duration: 500, easing: EASE_OUT })));
    tag.set(withDelay(800, withTiming(1, { duration: 400, easing: EASE_OUT })));
    layer.set(withDelay(1650, withTiming(0, { duration: 260, easing: EASE_OUT }, finish)));
  }, [reduced, lift, word, line, tag, layer]);

  // Safety net: never hold the app behind the launch layer if the image load event never fires.
  useEffect(() => {
    const timer = setTimeout(start, 1500);
    return () => clearTimeout(timer);
  }, [start]);

  const layerStyle = useAnimatedStyle(() => ({ opacity: layer.get() }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -64 * lift.get() }, { scale: 1 - 0.5 * lift.get() }],
  }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.get(),
    transform: [{ translateY: 14 * (1 - word.get()) }],
  }));
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: line.get() }] }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: tag.get() }));

  return (
    <Animated.View style={[styles.container, layerStyle]}>
      <StatusBar style="light" hidden />
      <Animated.Image
        source={mark}
        style={[styles.mark, markStyle]}
        resizeMode="contain"
        onLoad={start}
        onError={start}
      />
      <View style={styles.textBlock} accessible accessibilityRole="header" accessibilityLabel="VAMO. Drop a reel. Find the place.">
        <Animated.Text style={[styles.wordmark, wordStyle]}>VAMO</Animated.Text>
        <View style={styles.lineTrack}>
          <Animated.View style={[styles.line, lineStyle]} />
        </View>
        <Animated.Text style={[styles.tagline, tagStyle]}>Drop a reel. Find the place.</Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: NATIVE_SPLASH_BG,
    zIndex: 999999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: MARK_SIZE,
    height: MARK_SIZE,
  },
  textBlock: {
    position: 'absolute',
    top: '50%',
    marginTop: 24,
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: Fonts.sansBold,
    fontSize: 30,
    letterSpacing: 12,
    // letterSpacing adds trailing space after the last letter; pad the left to keep it centred.
    paddingLeft: 12,
    color: Colors.ivoryMist,
  },
  lineTrack: {
    width: 56,
    height: 2,
    marginTop: 14,
    marginBottom: 16,
  },
  line: {
    ...StyleSheet.absoluteFill,
    borderRadius: 1,
    backgroundColor: Colors.racingRed,
    transformOrigin: 'left',
  },
  tagline: {
    fontFamily: Fonts.serifItalic,
    fontSize: 20,
    color: Colors.textSecondary,
  },
});

export default LaunchScreen;
