import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import MapView, {
  LatLng,
  Marker,
  PROVIDER_DEFAULT,
  Region,
  UrlTile,
} from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { MapMarker } from './MapMarker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Colors, Fonts, Radius, Shadows, Spacing } from '@/constants/theme';
import { isValidCoordinate } from '@/lib/maps';
import { BestGuess, NearbyPlace } from '@/types/analysis';
import { hapticFeedback } from '@/lib/haptics';
import { isDemoModeActive } from '@/lib/demo/demo-mode';

import { DARK_MUTED_MAP_STYLE, ENABLE_DARK_MAP_STYLE } from '@/constants/map-style';

export interface TravelMapProps {
  bestGuess?: BestGuess | null;
  nearbyPlaces?: NearbyPlace[];
  selectedPlaceId?: string | null;
  onSelectPlace?: (placeId: string, isPrimary: boolean) => void;
  showRecenterButton?: boolean;
  topOffset?: number;
  useDarkStyle?: boolean;
  style?: StyleProp<ViewStyle>;
}

export interface TravelMapRef {
  recenter: () => void;
  animateToPlace: (latitude: number, longitude: number) => void;
}

const MARKER_ANCHOR = { x: 0.5, y: 0.5 };

interface ValidMarkerItem {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  coordinate: LatLng;
  isPrimary: boolean;
  rawPlace?: NearbyPlace;
}

export const TravelMap = forwardRef<TravelMapRef, TravelMapProps>(
  (
    {
      bestGuess,
      nearbyPlaces = [],
      selectedPlaceId,
      onSelectPlace,
      showRecenterButton = true,
      topOffset,
      useDarkStyle = false,
      style,
    },
    ref
  ) => {
    const insets = useSafeAreaInsets();
    const mapRef = useRef<MapView>(null);
    const isDemo = isDemoModeActive();
    const [isMapReady, setIsMapReady] = useState(false);
    const [isLayoutReady, setIsLayoutReady] = useState(false);
    const [tracksViewChanges, setTracksViewChanges] = useState(true);

    // Keep tracksViewChanges active initially and whenever selected pin changes, then disable for 60fps pans
    useEffect(() => {
      setTracksViewChanges(true);
      const timer = setTimeout(() => {
        setTracksViewChanges(false);
      }, 550);
      return () => clearTimeout(timer);
    }, [selectedPlaceId]);

    // 1. Filter and normalize valid geographic coordinates
    const validMarkers = useMemo<ValidMarkerItem[]>(() => {
      const list: ValidMarkerItem[] = [];
      const seenIds = new Set<string>();

      // Primary destination marker
      if (
        bestGuess &&
        typeof bestGuess.latitude === 'number' &&
        typeof bestGuess.longitude === 'number' &&
        isValidCoordinate(bestGuess.latitude, bestGuess.longitude)
      ) {
        const primaryId = bestGuess.place_id || 'primary_destination';
        seenIds.add(primaryId);
        list.push({
          id: primaryId,
          name: bestGuess.name || 'Destination',
          latitude: bestGuess.latitude,
          longitude: bestGuess.longitude,
          coordinate: {
            latitude: bestGuess.latitude,
            longitude: bestGuess.longitude,
          },
          isPrimary: true,
        });
      }

      // Nearby places markers
      nearbyPlaces.forEach((place, index) => {
        if (
          place &&
          typeof place.latitude === 'number' &&
          typeof place.longitude === 'number' &&
          isValidCoordinate(place.latitude, place.longitude)
        ) {
          let uniqueId = place.place_id || `nearby_${index}`;
          if (seenIds.has(uniqueId)) {
            uniqueId = `${uniqueId}_${index}`;
          }
          seenIds.add(uniqueId);

          list.push({
            id: uniqueId,
            name: place.name || 'Point of Interest',
            latitude: place.latitude,
            longitude: place.longitude,
            coordinate: {
              latitude: place.latitude,
              longitude: place.longitude,
            },
            isPrimary: false,
            rawPlace: place,
          });
        }
      });

      return list;
    }, [bestGuess, nearbyPlaces]);

    // 2. Compute initial camera region
    const initialRegion = useMemo<Region | undefined>(() => {
      if (validMarkers.length === 0) return undefined;

      if (validMarkers.length === 1) {
        return {
          latitude: validMarkers[0].latitude,
          longitude: validMarkers[0].longitude,
          latitudeDelta: 0.035,
          longitudeDelta: 0.035,
        };
      }

      let minLat = 90;
      let maxLat = -90;
      let minLng = 180;
      let maxLng = -180;

      validMarkers.forEach((m) => {
        if (m.latitude < minLat) minLat = m.latitude;
        if (m.latitude > maxLat) maxLat = m.latitude;
        if (m.longitude < minLng) minLng = m.longitude;
        if (m.longitude > maxLng) maxLng = m.longitude;
      });

      const centerLat = (minLat + maxLat) / 2;
      const centerLng = (minLng + maxLng) / 2;
      const latDelta = Math.max((maxLat - minLat) * 1.5, 0.03);
      const lngDelta = Math.max((maxLng - minLng) * 1.5, 0.03);

      return {
        latitude: centerLat,
        longitude: centerLng,
        latitudeDelta: latDelta,
        longitudeDelta: lngDelta,
      };
    }, [validMarkers]);

    // 3. Recenter function fitting all points
    const handleRecenter = useCallback(() => {
      if (!mapRef.current || validMarkers.length === 0) return;

      let minLat = 90;
      let maxLat = -90;
      let minLng = 180;
      let maxLng = -180;

      validMarkers.forEach((m) => {
        if (m.latitude < minLat) minLat = m.latitude;
        if (m.latitude > maxLat) maxLat = m.latitude;
        if (m.longitude < minLng) minLng = m.longitude;
        if (m.longitude > maxLng) maxLng = m.longitude;
      });

      const isSinglePoint =
        validMarkers.length === 1 ||
        (Math.abs(maxLat - minLat) < 0.0001 && Math.abs(maxLng - minLng) < 0.0001);

      if (isSinglePoint) {
        mapRef.current.animateToRegion(
          {
            latitude: validMarkers[0].latitude,
            longitude: validMarkers[0].longitude,
            latitudeDelta: 0.03,
            longitudeDelta: 0.03,
          },
          400
        );
        return;
      }

      const coordinates: LatLng[] = validMarkers.map((m) => ({
        latitude: m.latitude,
        longitude: m.longitude,
      }));

      mapRef.current.fitToCoordinates(coordinates, {
        edgePadding: {
          top: 60,
          right: 40,
          bottom: 210, // Account for bottom sheet peek preview
          left: 40,
        },
        animated: true,
      });
    }, [validMarkers]);

    // 4. Animate to specific place
    const animateToPlace = useCallback((lat: number, lng: number) => {
      if (!mapRef.current || !isValidCoordinate(lat, lng)) return;
      mapRef.current.animateToRegion(
        {
          latitude: lat,
          longitude: lng,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        },
        350
      );
    }, []);

    // Expose ref actions
    useImperativeHandle(
      ref,
      () => ({
        recenter: handleRecenter,
        animateToPlace,
      }),
      [handleRecenter, animateToPlace]
    );

    // Initial fit once both map and native layout are fully ready
    useEffect(() => {
      if (isMapReady && isLayoutReady && validMarkers.length > 0) {
        const timer = setTimeout(() => {
          handleRecenter();
        }, 350);
        return () => clearTimeout(timer);
      }
    }, [isMapReady, isLayoutReady, validMarkers.length, handleRecenter]);

    // Animate map when selectedPlaceId changes
    useEffect(() => {
      if (!selectedPlaceId || !isMapReady) return;
      const target = validMarkers.find((m) => m.id === selectedPlaceId);
      if (target) {
        animateToPlace(target.latitude, target.longitude);
      }
    }, [selectedPlaceId, isMapReady, validMarkers, animateToPlace]);

    // Empty state if no coordinates are valid
    if (validMarkers.length === 0) {
      return (
        <View style={[styles.container, styles.emptyContainer, style]}>
          <EmptyState
            icon={<Ionicons name="map-outline" size={32} color={Colors.textMuted} />}
            eyebrow="COORDINATES UNAVAILABLE"
            title="No Map Coordinates Found"
            description="Geographic coordinates could not be resolved from this destination's analysis."
          />
        </View>
      );
    }

    if (Platform.OS === 'android' && !Constants.expoConfig?.extra?.androidMapsKeySet) {
      return (
        <View style={[styles.container, styles.emptyContainer, style]}>
          <EmptyState
            icon={<Ionicons name="map-outline" size={32} color={Colors.textMuted} />}
            eyebrow="MAP UNAVAILABLE"
            title="Maps aren't set up in this build"
            description="Use Directions to open this place in your maps app."
          />
        </View>
      );
    }

    const resolvedFloatingTop = topOffset ?? Math.max(insets.top, 16) + 62;

    return (
      <View style={[styles.container, style]}>
        <MapView
          ref={mapRef}
          provider={PROVIDER_DEFAULT}
          style={StyleSheet.absoluteFill}
          initialRegion={initialRegion}
          onMapReady={() => setIsMapReady(true)}
          onLayout={() => setIsLayoutReady(true)}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
          rotateEnabled={true}
          pitchEnabled={true}
          scrollEnabled={true}
          zoomEnabled={true}
          minZoomLevel={2}
          maxZoomLevel={19}
          toolbarEnabled={false}
          customMapStyle={ENABLE_DARK_MAP_STYLE && useDarkStyle && !isDemo ? DARK_MUTED_MAP_STYLE : undefined}
          mapType={isDemo ? 'none' : 'standard'}
        >
          {isDemo && (
            <UrlTile
              urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maximumZ={19}
              minimumZ={1}
              shouldReplaceMapContent={true}
              flipY={false}
            />
          )}
          {validMarkers.map((marker) => {
            const isSelected = selectedPlaceId === marker.id;
            return (
              <Marker
                key={marker.id}
                coordinate={marker.coordinate}
                anchor={MARKER_ANCHOR}
                tracksViewChanges={tracksViewChanges}
                zIndex={marker.isPrimary ? (isSelected ? 1100 : 1000) : isSelected ? 950 : 500}
                onPress={() => {
                  hapticFeedback.selection();
                  onSelectPlace?.(marker.id, marker.isPrimary);
                }}
              >
                <MapMarker
                  isPrimary={marker.isPrimary}
                  isSelected={isSelected}
                  title={marker.name}
                  category={marker.rawPlace?.category || (marker.rawPlace?.types ? marker.rawPlace.types[0] : undefined)}
                />
              </Marker>
            );
          })}
        </MapView>

        {isDemo && (
          <View style={styles.osmAttributionPill} pointerEvents="none">
            <Text style={styles.osmAttributionText}>© OpenStreetMap contributors</Text>
          </View>
        )}

        {/* Floating Controls Bar (Recenter button + pin counter badge) */}
        <View style={[styles.floatingControls, { top: resolvedFloatingTop }]}>
          <View style={styles.pinCountBadge}>
            <Ionicons name="location" size={12} color={Colors.textPrimary} />
            <Text style={styles.pinCountText}>
              {validMarkers.length} {validMarkers.length === 1 ? 'Pin' : 'Pins'}
            </Text>
          </View>

          {showRecenterButton && (
            <Pressable
              onPress={() => {
                hapticFeedback.light();
                handleRecenter();
              }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Recenter map to show all places"
              style={({ pressed }) => [
                styles.recenterButton,
                pressed && styles.recenterButtonPressed,
              ]}
            >
              <Ionicons name="scan-outline" size={18} color={Colors.textPrimary} />
            </Pressable>
          )}
        </View>
      </View>
    );
  }
);

TravelMap.displayName = 'TravelMap';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: Colors.canvas,
  },
  emptyContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  floatingControls: {
    position: 'absolute',
    top: Spacing.base,
    left: Spacing.base,
    right: Spacing.base,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  pinCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8, 18, 24, 0.94)',
    paddingHorizontal: Spacing.sm + 4,
    paddingVertical: 7,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(251, 244, 227, 0.22)',
    ...Shadows.sm,
    gap: 5,
  },
  pinCountText: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 12,
    color: Colors.ivoryMist,
  },
  recenterButton: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(8, 18, 24, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(251, 244, 227, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
  },
  recenterButtonPressed: {
    backgroundColor: 'rgba(14, 26, 34, 0.95)',
    transform: [{ scale: 0.94 }],
  },
  osmAttributionPill: {
    position: 'absolute',
    top: 72,
    right: Spacing.md,
    backgroundColor: 'rgba(5, 11, 14, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    zIndex: 10,
  },
  osmAttributionText: {
    fontFamily: Fonts.sansRegular,
    fontSize: 9,
    color: Colors.textSecondary,
    letterSpacing: 0.2,
  },
});

export default TravelMap;
