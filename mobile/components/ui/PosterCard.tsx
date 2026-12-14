import React, { useMemo, useState } from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Fonts, Radius, Spacing } from "@/constants/theme";
import { PlaceAtmosphereInput } from "@/types/atmosphere";
import { resolveDestinationImage } from "@/lib/atmosphere/imagery-resolver";
import { hapticFeedback } from "@/lib/haptics";

export interface PosterCardProps {
  title: string;
  subtitle?: string;
  imageUrl?: string | number | null;
  category?: string;
  isSaved?: boolean;
  onPress: () => void;
  onToggleSave?: () => void;
  aspectRatio?: number;
  city?: string | null;
  country?: string | null;
  place?: PlaceAtmosphereInput | null;
  style?: StyleProp<ViewStyle>;
}

export const PosterCard: React.FC<PosterCardProps> = ({
  title,
  subtitle,
  imageUrl,
  category,
  isSaved = false,
  onPress,
  onToggleSave,
  aspectRatio = 3 / 4,
  city,
  country,
  place,
  style,
}) => {
  const [imageError, setImageError] = useState(false);

  const fallbackPhoto = useMemo(() => {
    return resolveDestinationImage(
      place || {
        name: title,
        city,
        country,
      },
    );
  }, [place, title, city, country]);

  // Reset error state whenever imageUrl changes
  React.useEffect(() => {
    setImageError(false);
  }, [imageUrl]);

  const handleToggleSave = (e: any) => {
    e?.stopPropagation?.();
    hapticFeedback.light();
    onToggleSave?.();
  };

  const hasImage = Boolean(
    imageUrl &&
    !imageError &&
    (typeof imageUrl === "number" ||
      (typeof imageUrl === "string" && imageUrl.trim().length > 0)),
  );

  const imageSource = React.useMemo(() => {
    if (!hasImage) return null;
    if (typeof imageUrl === "string") {
      return { uri: imageUrl };
    }
    return imageUrl;
  }, [hasImage, imageUrl]);

  // The save button is a sibling layered over the card, not a child: a button inside a button
  // is invalid on web and confuses screen readers on every platform.
  return (
    <View style={[styles.container, { aspectRatio }, style]}>
      <Pressable
        onPress={() => {
          hapticFeedback.selection();
          onPress();
        }}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${subtitle || ""}`}
        style={({ pressed }) => [
          StyleSheet.absoluteFill,
          pressed && styles.pressed,
        ]}
      >
        {hasImage && imageSource ? (
          // Full-bleed destination photography
          <Image
            source={imageSource}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="disk"
            transition={250}
            onLoad={(e) => {
              if (__DEV__) {
                console.log(
                  `[PosterCard] Photo loaded: "${title}" (${e.source.width}x${e.source.height})`,
                );
              }
            }}
            onError={(err) => {
              console.warn(
                `[PosterCard] Photo load failed for "${title}":`,
                imageUrl,
                err.error,
              );
              setImageError(true);
            }}
          />
        ) : (
          // Destination photography fallback + watermark icon
          <View style={StyleSheet.absoluteFill}>
            <Image
              source={
                typeof fallbackPhoto === "string"
                  ? { uri: fallbackPhoto }
                  : fallbackPhoto
              }
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="disk"
            />
            <View style={[StyleSheet.absoluteFill, styles.fallbackOverlay]} />
            <View style={styles.fallbackIconWrapper}>
              <Ionicons
                name="compass-outline"
                size={32}
                color="rgba(251, 244, 227, 0.45)"
              />
            </View>
          </View>
        )}

        {/* Scrim Overlay: darkened at the bottom for typography legibility */}
        <LinearGradient
          colors={[
            "rgba(8, 18, 24, 0.15)",
            "transparent",
            "rgba(5, 11, 14, 0.88)",
          ]}
          locations={[0, 0.4, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Top Controls: Category Pill (the bookmark sits outside this Pressable, see below) */}
        <View style={styles.topRow}>
          {category ? (
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText} numberOfLines={1}>
                {category.toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Bottom Content: Oversized Display Title + Subtitle */}
        <View style={styles.bottomContent}>
          {subtitle ? (
            <View style={styles.subtitleRow}>
              <Ionicons
                name="location-sharp"
                size={11}
                color="rgba(251, 244, 227, 0.8)"
              />
              <Text style={styles.subtitleText} numberOfLines={1}>
                {subtitle}
              </Text>
            </View>
          ) : null}

          {/* Large Poster Display Name (Instrument Serif) */}
          <Text
            style={styles.titleText}
            numberOfLines={3}
            adjustsFontSizeToFit={true}
            minimumFontScale={0.8}
          >
            {title}
          </Text>
        </View>
      </Pressable>

      {onToggleSave && (
        <Pressable
          onPress={handleToggleSave}
          hitSlop={10}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={
            isSaved ? "Remove from saved" : "Save destination"
          }
          style={({ pressed }) => [
            styles.bookmarkButton,
            styles.bookmarkFloat,
            isSaved && styles.bookmarkButtonActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={isSaved ? "bookmark" : "bookmark-outline"}
            size={15}
            color={isSaved ? Colors.racingRed : Colors.ivoryMist}
          />
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    borderRadius: Radius.xxl,
    overflow: "hidden",
    backgroundColor: Colors.canvasDeep,
    position: "relative",
    borderWidth: 1,
    borderColor: Colors.glassBorder,
  },
  topRow: {
    position: "absolute",
    top: Spacing.md,
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32, // bookmark height, so the pill stays vertically centred with it
    zIndex: 2,
  },
  bookmarkFloat: {
    position: "absolute",
    top: Spacing.md,
    right: Spacing.md,
    zIndex: 3,
  },
  categoryPill: {
    backgroundColor: "rgba(8, 18, 24, 0.65)",
    borderWidth: 1,
    borderColor: "rgba(251, 244, 227, 0.18)",
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 3,
  },
  categoryText: {
    fontFamily: Fonts.sansBold,
    fontSize: 9,
    letterSpacing: 1.2,
    color: Colors.ivoryMist,
  },
  bookmarkButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(8, 18, 24, 0.65)",
    borderWidth: 1,
    borderColor: "rgba(251, 244, 227, 0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  bookmarkButtonActive: {
    backgroundColor: "rgba(8, 18, 24, 0.85)",
    borderColor: Colors.racingRed,
  },
  bottomContent: {
    position: "absolute",
    bottom: Spacing.base,
    left: Spacing.base,
    right: Spacing.base,
    zIndex: 2,
  },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginBottom: 4,
  },
  subtitleText: {
    fontFamily: Fonts.sansMedium,
    fontSize: 11,
    color: "rgba(251, 244, 227, 0.85)",
    letterSpacing: 0.3,
  },
  titleText: {
    fontFamily: Fonts.serifRegular,
    fontSize: 28,
    lineHeight: 32,
    color: Colors.ivoryMist,
    letterSpacing: -0.4,
  },
  fallbackIconWrapper: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 44,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  fallbackOverlay: {
    backgroundColor: "rgba(6, 12, 16, 0.48)",
  },
});

export default PosterCard;
