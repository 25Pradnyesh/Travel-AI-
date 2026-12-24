import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Colors, Fonts } from '@/constants/theme';
import { hapticFeedback } from '@/lib/haptics';
import { StampInfo, subscribeToStamps } from '@/lib/stamp';
import { Stamp } from './Stamp';

const AUTO_CLOSE_MS = 5000;
const STAMP_W = 248;
const BACKDROP = '#08090B';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

function formatPostmarkDate(date: Date) {
  return date
    .toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    })
    .toUpperCase();
}

export function StampOverlay() {
  const [stamp, setStamp] = useState<StampInfo | null>(null);
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const closingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const backdrop = useSharedValue(0);
  const enter = useSharedValue(0); // 0 → 1 stamp lands
  const postmark = useSharedValue(0);
  const leave = useSharedValue(0); // 0 → 1 stamp flies to the Saved tab

  const clear = useCallback(() => {
    closingRef.current = false;
    setStamp(null);
  }, []);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    backdrop.set(withTiming(0, { duration: 380, easing: EASE_IN_OUT }));
    leave.set(
      withTiming(1, { duration: reduced ? 200 : 420, easing: EASE_IN_OUT }, (finished) => {
        if (finished) scheduleOnRN(clear);
      })
    );
  }, [backdrop, leave, reduced, clear]);

  useEffect(
    () =>
      subscribeToStamps((next) => {
        if (timerRef.current) clearTimeout(timerRef.current);
        closingRef.current = false;
        setStamp(next);
        leave.set(0);
        enter.set(0);
        postmark.set(0);
        backdrop.set(withTiming(1, { duration: 200, easing: EASE_OUT }));
        enter.set(withTiming(1, { duration: reduced ? 200 : 320, easing: EASE_OUT }));
        postmark.set(
          withDelay(reduced ? 0 : 420, withTiming(1, { duration: 180, easing: EASE_OUT }))
        );
        // The postmark "thud" lands with its visual.
        setTimeout(() => hapticFeedback.medium(), reduced ? 0 : 420);
        AccessibilityInfo.announceForAccessibility(
          `Saved ${next.name}. Stamp added to your collection.`
        );
        timerRef.current = setTimeout(() => close(), AUTO_CLOSE_MS);
      }),
    [backdrop, enter, postmark, leave, reduced, close]
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdrop.get() * 0.94,
  }));
  const closeHintStyle = useAnimatedStyle(() => ({
    opacity: backdrop.get() * 0.5,
  }));

  // Saved is the leftmost tab: the stamp shrinks into it instead of just fading out.
  const flyX = -width * 0.33;
  const flyY = height * 0.5 - 40;
  const stampStyle = useAnimatedStyle(() => {
    const e = enter.get();
    const l = leave.get();
    if (reduced) return { opacity: e * (1 - l) };
    return {
      opacity: e * (1 - l * l),
      transform: [
        { translateX: flyX * l },
        { translateY: flyY * l },
        { scale: (1.25 - 0.25 * e) * (1 - 0.85 * l) },
        { rotate: `${-9 + 6 * e - 12 * l}deg` },
      ],
    };
  });
  const postmarkStyle = useAnimatedStyle(() => {
    const p = postmark.get();
    return {
      opacity: p * 0.9,
      transform: [{ scale: reduced ? 1 : 1.5 - 0.5 * p }, { rotate: '-14deg' }],
    };
  });

  if (!stamp) return null;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      <Pressable
        style={styles.center}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={`Saved ${stamp.name}. Close`}
      >
        <Animated.View style={stampStyle}>
          <Stamp stamp={stamp} width={STAMP_W} holeColor={BACKDROP} />
          <Animated.View style={[styles.postmark, postmarkStyle]}>
            <Text style={styles.postmarkBrand}>VAMO</Text>
            <Text style={styles.postmarkText}>SAVED</Text>
            <Text style={styles.postmarkText}>{formatPostmarkDate(new Date())}</Text>
          </Animated.View>
        </Animated.View>
        <Animated.Text style={[styles.closeHint, closeHintStyle]}>Close</Animated.Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: BACKDROP },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  postmark: {
    position: 'absolute',
    right: -22,
    top: 30,
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2.5,
    borderColor: Colors.racingRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postmarkBrand: {
    fontFamily: Fonts.sansBold,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 3,
    color: Colors.racingRed,
  },
  postmarkText: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: 1.5,
    color: Colors.racingRed,
  },
  closeHint: {
    position: 'absolute',
    bottom: 64,
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    letterSpacing: 1,
    color: Colors.ivoryMist,
  },
});
