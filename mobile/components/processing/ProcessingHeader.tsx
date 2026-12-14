import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { hapticFeedback } from '@/lib/haptics';

export interface ProcessingHeaderProps {
  onCancel: () => void;
}

export const ProcessingHeader: React.FC<ProcessingHeaderProps> = ({ onCancel }) => {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, Spacing.base) }]}>
      <Pressable
        onPress={() => {
          hapticFeedback.light();
          onCancel();
        }}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Cancel reel analysis"
        style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
      >
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.xl,
    zIndex: 10,
  },
  cancel: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
    color: Colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
    transform: [{ scale: 0.97 }],
  },
});

export default ProcessingHeader;
