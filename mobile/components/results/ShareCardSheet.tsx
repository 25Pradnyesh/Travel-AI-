import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useReducedMotion } from 'react-native-reanimated';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Colors, Fonts, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { hapticFeedback } from '@/lib/haptics';
import { logTap } from '@/lib/dev/tap-logger';

const GOLD = '#D4B26A';

export interface ShareCardSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Country (or the most general place line we have). */
  country?: string | null;
  imageUrl?: string | number | null;
  /** Author and license, shown on the card because CC BY / BY-SA photos require it. */
  photoCredit?: string | null;
  /** Text shared when an image cannot be made (web, or capture failed). */
  fallbackMessage: string;
}

/** Story-sized (9:16) card of a found place, captured to PNG and handed to the system share sheet. */
export const ShareCardSheet: React.FC<ShareCardSheetProps> = ({
  visible,
  onClose,
  title,
  country,
  imageUrl,
  photoCredit,
  fallbackMessage,
}) => {
  const reducedMotion = useReducedMotion();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const cardRef = useRef<View>(null);
  const [imageSettled, setImageSettled] = useState(false);
  const [sharing, setSharing] = useState(false);

  const hasPhoto = typeof imageUrl === 'number' || (typeof imageUrl === 'string' && imageUrl.trim().length > 0);
  // No photo means a plain onyx card: a stock picture would claim to show a place it doesn't.
  const imageSource = typeof imageUrl === 'string' ? { uri: imageUrl } : imageUrl;
  const credit = hasPhoto ? photoCredit?.trim().replace(/^photo:\s*/i, '') : null;

  useEffect(() => {
    if (visible) setImageSettled(!hasPhoto);
  }, [visible, hasPhoto, imageUrl]);

  // Fit the card between the header and the share button on any phone.
  const cardWidth = Math.round(Math.min(screenWidth - 64, 340, (screenHeight - 220) * (9 / 16)));
  const s = cardWidth / 360;

  const handleShare = async () => {
    logTap('ShareCard:Share');
    hapticFeedback.light();
    setSharing(true);
    try {
      if (Platform.OS !== 'web' && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, width: 1080, height: 1920 });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: `Share ${title}` });
        return;
      }
      // shortcut: web shares text only (remote photos taint a canvas), upgrade with a server-rendered card.
      await Share.share({ title, message: fallbackMessage });
    } catch {
      try {
        await Share.share({ title, message: fallbackMessage });
      } catch {
        // User cancelled.
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close share preview"
        />

        <View
          ref={cardRef}
          collapsable={false}
          style={[styles.card, { width: cardWidth, borderRadius: 20 * s }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Story card: ${title}${country ? `, ${country}` : ''}. Found with VAMO.`}
        >
          {hasPhoto ? (
            <Image
              source={imageSource}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="disk"
              transition={reducedMotion ? 0 : 200}
              onLoad={() => setImageSettled(true)}
              onError={() => setImageSettled(true)}
            />
          ) : null}
          <LinearGradient
            colors={['rgba(12, 12, 12, 0.55)', 'transparent', 'transparent', 'rgba(12, 12, 12, 0.92)']}
            locations={[0, 0.22, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.brandRow, { top: 22 * s, left: 22 * s, gap: 8 * s }]}>
            <Image
              source={require('@/assets/images/logo-mark.png')}
              style={{ width: 22 * s, height: 22 * s }}
              contentFit="contain"
            />
            <Text style={[styles.brandText, { fontSize: 13 * s, letterSpacing: 3 * s }]}>VAMO</Text>
          </View>

          <View style={[styles.bottom, { left: 24 * s, right: 24 * s, bottom: 26 * s }]}>
            {country ? (
              <Text style={[styles.country, { fontSize: 12 * s, letterSpacing: 2.4 * s, marginBottom: 8 * s }]} numberOfLines={1}>
                {country.toUpperCase()}
              </Text>
            ) : null}
            <Text
              style={[styles.title, { fontSize: 46 * s, lineHeight: 50 * s }]}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {title}
            </Text>
            <View style={[styles.rule, { width: 36 * s, marginVertical: 14 * s }]} />
            <Text style={[styles.found, { fontSize: 13 * s }]}>Found with VAMO</Text>
            {credit ? (
              <Text style={[styles.credit, { fontSize: 9 * s, marginTop: 10 * s }]} numberOfLines={1}>
                Photo: {credit}
              </Text>
            ) : null}
          </View>
        </View>

        <Pressable
          onPress={handleShare}
          disabled={sharing || !imageSettled}
          accessibilityRole="button"
          accessibilityLabel="Share story card"
          accessibilityState={{ disabled: sharing || !imageSettled, busy: sharing }}
          style={({ pressed }) => [
            styles.shareButton,
            (sharing || !imageSettled) && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {sharing || !imageSettled ? (
            <ActivityIndicator color={Colors.onyx} />
          ) : (
            <Ionicons name="share-outline" size={18} color={Colors.onyx} />
          )}
          <Text style={styles.shareText}>Share to stories</Text>
        </Pressable>

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
        >
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 8, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.base,
  },
  card: {
    aspectRatio: 9 / 16,
    overflow: 'hidden',
    backgroundColor: Colors.onyx,
  },
  brandRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandText: {
    fontFamily: Fonts.sansBold,
    color: Colors.ivoryMist,
  },
  bottom: {
    position: 'absolute',
  },
  country: {
    fontFamily: Fonts.sansSemiBold,
    color: GOLD,
  },
  title: {
    fontFamily: Fonts.serifItalic,
    color: Colors.ivoryMist,
  },
  rule: {
    height: 1,
    backgroundColor: GOLD,
  },
  found: {
    fontFamily: Fonts.sansMedium,
    color: 'rgba(251, 244, 227, 0.85)',
  },
  credit: {
    fontFamily: Fonts.sansRegular,
    color: 'rgba(251, 244, 227, 0.6)',
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: TouchTarget.minHeight + 4,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.pill,
    backgroundColor: Colors.ivoryMist,
  },
  shareText: {
    fontFamily: Fonts.sansSemiBold,
    fontSize: 15,
    color: Colors.onyx,
  },
  closeButton: {
    minHeight: TouchTarget.minHeight,
    minWidth: TouchTarget.minHeight * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    color: 'rgba(251, 244, 227, 0.75)',
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ShareCardSheet;
