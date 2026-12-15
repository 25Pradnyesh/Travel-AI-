import React, { useCallback, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { Stamp, STAMP_RATIO } from '@/components/ui/Stamp';
import { hapticFeedback } from '@/lib/haptics';
import { SavedPlace, useSavedPlaces } from '@/lib/storage/saved-places';
import { stampFromPlace } from '@/lib/stamp';

const PAGE = '#08090B';
const GAP = Spacing.lg;
// A slight, stable tilt per stamp makes the grid read as a collection, not a table.
const TILTS = ['-2deg', '1.5deg', '1deg', '-1.5deg'];

export default function PassportScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { savedPlaces } = useSavedPlaces();
  const stampWidth = Math.min(200, (Math.min(width, 520) - GAP * 3) / 2);

  const places = useMemo(
    () => [...savedPlaces].sort((a, b) => b.saved_at - a.saved_at),
    [savedPlaces]
  );
  const countryCount = useMemo(
    () => new Set(places.map((p) => stampFromPlace(p).region?.toLowerCase()).filter(Boolean)).size,
    [places]
  );

  const openPlace = useCallback((place: SavedPlace) => {
    hapticFeedback.light();
    router.push({ pathname: '/place/[id]', params: { id: place.id, name: place.name } });
  }, []);

  const summary =
    places.length === 0
      ? 'No stamps yet'
      : `${places.length} ${places.length === 1 ? 'stamp' : 'stamps'} · ${countryCount} ${
          countryCount === 1 ? 'country' : 'countries'
        }`;

  return (
    <View style={[styles.page, { paddingTop: insets.top + Spacing.sm }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color={Colors.ivoryMist} />
        </Pressable>
        <View>
          <Text style={styles.title} accessibilityRole="header">
            Passport
          </Text>
          <Text style={styles.summary}>{summary}</Text>
        </View>
      </View>

      <FlatList
        data={places}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + Spacing.huge }]}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => openPlace(item)}
            accessibilityRole="button"
            accessibilityLabel={`${item.name} stamp. Open place`}
            style={({ pressed }) => [
              { width: stampWidth, height: stampWidth * STAMP_RATIO },
              {
                transform: [{ rotate: TILTS[index % TILTS.length] }, { scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Stamp stamp={stampFromPlace(item)} width={stampWidth} holeColor={PAGE} />
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Your passport is empty.</Text>
            <Text style={styles.emptyBody}>
              Save a place from any Reel and its stamp lands here.
            </Text>
            <Pressable
              onPress={() => router.replace('/')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.emptyButton, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.emptyButtonText}>Analyze a Reel</Text>
            </Pressable>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  title: { fontFamily: Fonts.serifItalic, fontSize: 34, lineHeight: 38, color: Colors.ivoryMist },
  summary: {
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
    letterSpacing: 0.5,
    color: Colors.textSecondary,
  },
  grid: { paddingHorizontal: GAP, paddingTop: Spacing.md, gap: GAP * 1.5, alignItems: 'center' },
  row: { gap: GAP, justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: Spacing.huge, paddingHorizontal: Spacing.xl, gap: 10 },
  emptyTitle: { fontFamily: Fonts.serifItalic, fontSize: 26, color: Colors.ivoryMist },
  emptyBody: {
    fontFamily: Fonts.sansRegular,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: Spacing.md,
    minHeight: 44,
    paddingHorizontal: Spacing.xl,
    borderRadius: 999,
    backgroundColor: Colors.racingRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { fontFamily: Fonts.sansSemiBold, fontSize: 15, color: '#FFFFFF' },
});
