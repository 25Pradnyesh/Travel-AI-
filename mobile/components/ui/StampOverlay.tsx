import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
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

const AUTO_CLOSE_MS = 5000;
const STAMP_W = 248;
const STAMP_H = 330;
const EDGE = 14; // cream border width
const HOLE = 12; // perforation diameter
const BACKDROP = '#08090B';
const CREAM = '#F3E8CF';
const BAND = '#14263D';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

// Perforations are backdrop-colored circles centered on the stamp's edge.
function Perforations() {
  const holes: React.ReactElement[] = [];
  const across = Math.floor(STAMP_W / (HOLE * 1.6));
  const down = Math.floor(STAMP_H / (HOLE * 1.6));
  for (let i = 0; i <= across; i++) {
    const left = (i * STAMP_W) / across - HOLE / 2;
    holes.push(<View key={`t${i}`} style={[styles.hole, { left, top: -HOLE / 2 }]} />);
    holes.push(<View key={`b${i}`} style={[styles.hole, { left, bottom: -HOLE / 2 }]} />);
  }
  for (let i = 1; i < down; i++) {
    const top = (i * STAMP_H) / down - HOLE / 2;
    holes.push(<View key={`l${i}`} style={[styles.hole, { top, left: -HOLE / 2 }]} />);
    holes.push(<View key={`r${i}`} style={[styles.hole, { top, right: -HOLE / 2 }]} />);
  }
  return <>{holes}</>;
}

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
        <Animated.View style={[styles.stamp, stampStyle]}>
          <Perforations />
          <View style={styles.art}>
            {stamp.photo ? (
              <Image
                source={typeof stamp.photo === 'string' ? { uri: stamp.photo } : stamp.photo}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.artFallback]} />
            )}
            <View style={styles.topShade} />
            {stamp.region ? (
              <Text style={styles.region} numberOfLines={1}>
                {stamp.region.toUpperCase()}
              </Text>
            ) : null}
            <View style={styles.band}>
              <View style={styles.rule} />
              <Text
                style={styles.name}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
              >
                {stamp.name.toUpperCase()}
              </Text>
              <View style={styles.rule} />
            </View>
          </View>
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
  stamp: {
    width: STAMP_W,
    height: STAMP_H,
    backgroundColor: CREAM,
    padding: EDGE,
  },
  hole: {
    position: 'absolute',
    width: HOLE,
    height: HOLE,
    borderRadius: HOLE / 2,
    backgroundColor: BACKDROP,
  },
  art: { flex: 1, overflow: 'hidden', backgroundColor: BAND },
  artFallback: { backgroundColor: '#3B6E8F' },
  topShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 56,
    backgroundColor: 'rgba(8, 9, 11, 0.28)',
  },
  region: {
    marginTop: 12,
    textAlign: 'center',
    fontFamily: Fonts.sansSemiBold,
    fontSize: 11,
    letterSpacing: 3,
    color: CREAM,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: BAND,
    alignItems: 'center',
    gap: 8,
  },
  rule: { width: 40, height: 2, backgroundColor: '#C9A24B' },
  name: {
    fontFamily: Fonts.serifRegular,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 1,
    color: CREAM,
    textAlign: 'center',
  },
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
