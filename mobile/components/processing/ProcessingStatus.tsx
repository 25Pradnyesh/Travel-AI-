import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { GlobeWindow } from './GlobeWindow';

// Honest semantic stages (no fake percentages); the screen advances the index.
export const SEMANTIC_STAGES = [
  'Reading the reel',
  'Inspecting scenery',
  'Resolving location',
  'Building your dossier',
] as const;

export interface ProcessingStatusProps {
  stageIndex: number;
  isLongRunning?: boolean;
}

/** Globe window, headline, one live stage line and a 4-segment progress line. Nothing else. */
export function ProcessingStatus({ stageIndex, isLongRunning = false }: ProcessingStatusProps) {
  const reduced = useReducedMotion();
  const stage = SEMANTIC_STAGES[Math.min(stageIndex, SEMANTIC_STAGES.length - 1)];

  return (
    <View style={styles.container}>
      <View style={styles.globe}>
        <GlobeWindow />
      </View>
      <Text style={styles.headline} accessibilityRole="header">
        Finding your place.
      </Text>

      <View
        style={styles.stageRow}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={stage}
        accessibilityValue={{ min: 1, max: SEMANTIC_STAGES.length, now: stageIndex + 1 }}
        accessibilityLiveRegion="polite"
      >
        <Animated.View style={[styles.dot, !reduced && DOT_PULSE]} />
        {/* key swap re-mounts the label so each new stage fades in */}
        <Animated.Text key={stage} entering={reduced ? undefined : FadeIn.duration(220)} style={styles.stage}>
          {stage}
        </Animated.Text>
      </View>

      <View style={styles.segments} importantForAccessibility="no-hide-descendants">
        {SEMANTIC_STAGES.map((label, i) => (
          <View
            key={label}
            style={[
              styles.segment,
              i < stageIndex && styles.segmentDone,
              i === stageIndex && styles.segmentCurrent,
            ]}
          />
        ))}
      </View>

      {isLongRunning && (
        <Animated.Text entering={reduced ? undefined : FadeIn.duration(300)} style={styles.note}>
          Taking a little longer than usual. Still working.
        </Animated.Text>
      )}
    </View>
  );
}

const SEGMENT_WIDTH = 32;

// Reanimated CSS animation; kept out of StyleSheet.create, whose web validator rejects keyframe objects.
const DOT_PULSE = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0.3 } },
  animationDuration: '900ms',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
} as const;

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  globe: {
    marginBottom: Spacing.xxl,
  },
  headline: {
    fontFamily: Fonts.serifItalic,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.5,
    color: Colors.ivoryMist,
    textAlign: 'center',
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: Spacing.xl,
    minHeight: 22,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.racingRed,
  },
  stage: {
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
    lineHeight: 20,
    color: Colors.ivoryMist,
  },
  segments: {
    flexDirection: 'row',
    gap: 6,
    marginTop: Spacing.base,
  },
  segment: {
    width: SEGMENT_WIDTH,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(251, 244, 227, 0.28)',
  },
  segmentDone: {
    backgroundColor: Colors.ivoryMist,
  },
  segmentCurrent: {
    backgroundColor: Colors.racingRed,
  },
  note: {
    marginTop: Spacing.lg,
    fontFamily: Fonts.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});

export default ProcessingStatus;
