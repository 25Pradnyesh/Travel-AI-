import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Fonts } from '@/constants/theme';
import { StampInfo } from '@/lib/stamp';

export const STAMP_RATIO = 330 / 248;
const CREAM = '#F3E8CF';
const BAND = '#14263D';

interface StampProps {
  stamp: StampInfo;
  width: number;
  /** Must match the surface behind the stamp: perforations are circles of this colour. */
  holeColor: string;
}

/** A perforated travel postage stamp: place photo, country, and name on a navy band. */
export function Stamp({ stamp, width, holeColor }: StampProps) {
  const k = width / 248;
  const height = width * STAMP_RATIO;
  const hole = Math.max(6, 12 * k);
  const across = Math.floor(width / (hole * 1.6));
  const down = Math.floor(height / (hole * 1.6));
  const holes: React.ReactElement[] = [];
  const holeStyle = {
    position: 'absolute' as const,
    width: hole,
    height: hole,
    borderRadius: hole / 2,
    backgroundColor: holeColor,
  };
  for (let i = 0; i <= across; i++) {
    const left = (i * width) / across - hole / 2;
    holes.push(<View key={`t${i}`} style={[holeStyle, { left, top: -hole / 2 }]} />);
    holes.push(<View key={`b${i}`} style={[holeStyle, { left, bottom: -hole / 2 }]} />);
  }
  for (let i = 1; i < down; i++) {
    const top = (i * height) / down - hole / 2;
    holes.push(<View key={`l${i}`} style={[holeStyle, { top, left: -hole / 2 }]} />);
    holes.push(<View key={`r${i}`} style={[holeStyle, { top, right: -hole / 2 }]} />);
  }

  return (
    <View style={[styles.stamp, { width, height, padding: 14 * k }]}>
      {holes}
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
        <View style={[styles.topShade, { height: 56 * k }]} />
        {stamp.region ? (
          <Text
            style={[
              styles.region,
              { marginTop: 12 * k, fontSize: Math.max(8, 11 * k), letterSpacing: 3 * k },
            ]}
            numberOfLines={1}
          >
            {stamp.region.toUpperCase()}
          </Text>
        ) : null}
        <View style={[styles.band, { paddingVertical: 12 * k, gap: 8 * k }]}>
          <View style={[styles.rule, { width: 40 * k }]} />
          <Text
            style={[styles.name, { fontSize: 26 * k, lineHeight: 28 * k }]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {stamp.name.toUpperCase()}
          </Text>
          <View style={[styles.rule, { width: 40 * k }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stamp: { backgroundColor: CREAM },
  art: { flex: 1, overflow: 'hidden', backgroundColor: BAND },
  artFallback: { backgroundColor: '#3B6E8F' },
  topShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(8, 9, 11, 0.28)',
  },
  region: {
    textAlign: 'center',
    fontFamily: Fonts.sansSemiBold,
    color: CREAM,
    paddingHorizontal: 6,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    backgroundColor: BAND,
    alignItems: 'center',
  },
  rule: { height: 2, backgroundColor: '#C9A24B' },
  name: {
    fontFamily: Fonts.serifRegular,
    letterSpacing: 1,
    color: CREAM,
    textAlign: 'center',
  },
});
