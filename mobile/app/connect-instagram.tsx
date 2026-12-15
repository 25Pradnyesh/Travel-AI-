import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GlassView } from '@/components/ui/GlassView';
import { Colors, Fonts, Radius, Spacing, TouchTarget } from '@/constants/theme';
import {
  clearPendingInstagramLink,
  getPendingInstagramLink,
  instagramTokenPattern,
  linkInstagram,
  setPendingInstagramLink,
  useAuth,
} from '@/lib/supabase';

type Status = { type: 'loading' } | { type: 'success' } | { type: 'error'; message: string };

export default function ConnectInstagramScreen() {
  const router = useRouter();
  const { token: param } = useLocalSearchParams<{ token?: string | string[] }>();
  const { isLoading, isAuthenticated, user } = useAuth();
  const [pendingToken] = useState(getPendingInstagramLink);
  const token = param === undefined ? pendingToken : param;
  const userId = user?.id;
  const [status, setStatus] = useState<Status>({ type: 'loading' });
  const attempt = useRef<{ token: string; userId: string; work: Promise<void> } | null>(null);
  const loginToken = useRef<string | null>(null);

  useEffect(() => {
    if (typeof token !== 'string' || !instagramTokenPattern.test(token)) {
      setStatus({ type: 'error', message: 'Open a fresh Connect VAMO link from your Instagram chat.' });
      return;
    }
    if (isLoading) return;
    if (!isAuthenticated || !userId) {
      if (loginToken.current !== token) {
        loginToken.current = token;
        setPendingInstagramLink(token);
        router.replace('/(auth)/login');
      }
      return;
    }

    if (attempt.current?.token !== token || attempt.current.userId !== userId) {
      clearPendingInstagramLink();
      attempt.current = { token, userId, work: linkInstagram(token) };
    }
    let active = true;
    setStatus({ type: 'loading' });
    attempt.current.work.then(
      () => { if (active) setStatus({ type: 'success' }); },
      (error: unknown) => {
        if (active) setStatus({
          type: 'error',
          message: error instanceof Error ? error.message : 'Could not connect Instagram.',
        });
      },
    );
    return () => { active = false; };
  }, [isAuthenticated, isLoading, router, token, userId]);

  const title = status.type === 'success' ? 'Instagram connected'
    : status.type === 'error' ? 'Couldn’t connect Instagram' : 'Connecting Instagram';

  return (
    <View style={styles.container}>
      <GlassView variant='dark' borderRadius={Radius.xl} style={styles.card}>
        {status.type === 'loading' && <ActivityIndicator color={Colors.icyBlue} />}
        <Text accessibilityRole='header' accessibilityLiveRegion='polite' style={styles.title}>{title}</Text>
        {status.type !== 'loading' && (
          <>
            <Text style={styles.description}>
              {status.type === 'success' ? 'Return to Instagram and tap Save to VAMO on your place.' : status.message}
            </Text>
            <Pressable accessibilityRole='button' style={styles.button} onPress={() => router.replace('/profile')}>
              <Text style={styles.buttonText}>Go to Profile</Text>
            </Pressable>
          </>
        )}
      </GlassView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.base,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.xl,
  },
  title: {
    color: Colors.ivoryMist,
    fontFamily: Fonts.sansSemiBold,
    fontSize: 20,
    textAlign: 'center',
  },
  description: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansRegular,
    textAlign: 'center',
    lineHeight: 20,
  },
  button: {
    minHeight: TouchTarget.minHeight,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.glassDarkBorder,
  },
  buttonText: {
    color: Colors.icyBlue,
    fontFamily: Fonts.sansSemiBold,
  },
});
