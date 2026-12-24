import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AtmosphereBackground } from '@/components/ui';
import { ProcessingError, ProcessingHeader, ProcessingStatus } from '@/components/processing';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { travelAiApi, classifyError } from '@/lib/api/travel-ai';
import { analysisStore } from '@/lib/api/analysis-store';
import { hapticFeedback } from '@/lib/haptics';
import { saveAnalysisToCloudHistory } from '@/lib/supabase';

import { useAtmosphere } from '@/context/AtmosphereContext';
import { useBackNavigation } from '@/lib/navigation';
import {
  useDemoMode,
  getActiveDemoScenario,
  isDemoModeActive,
  setActiveDemoScenario,
  DemoScenarioId,
} from '@/lib/demo/demo-mode';

function shortenReelUrl(fullUrl?: string): string {
  if (!fullUrl) return '';
  try {
    const cleaned = fullUrl.replace(/^https?:\/\/(www\.)?/, '');
    if (cleaned.length > 38) {
      return cleaned.slice(0, 35) + '...';
    }
    return cleaned;
  } catch {
    return fullUrl;
  }
}

export default function ProcessingScreen() {
  const insets = useSafeAreaInsets();
  const { resetActivePlace, setActivePlace } = useAtmosphere();
  const { url, scenarioId } = useLocalSearchParams<{ url?: string; scenarioId?: string }>();
  const [stageIndex, setStageIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState<string>("Couldn't identify this place.");

  const abortControllerRef = useRef<AbortController | null>(null);
  const isAnalyzingRef = useRef(false);
  const { isDemoMode } = useDemoMode();

  const runAnalysis = useCallback(async (targetUrl: string) => {
    if (isAnalyzingRef.current) return;
    isAnalyzingRef.current = true;

    // Immediately purge active destination photo and previous analysis result to eliminate stale state leaks
    resetActivePlace();
    analysisStore.clearAnalysisResult();
    setIsLoading(true);
    setErrorMessage(null);
    setElapsedSeconds(0);
    setStageIndex(0);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      if (isDemoModeActive()) {
        if (scenarioId === 'jeju' || scenarioId === 'rome' || scenarioId === 'kyoto') {
          await setActiveDemoScenario(scenarioId as DemoScenarioId);
        }
        const scenario = getActiveDemoScenario();

        // Run ~6s authentic processing animation
        // Stop the sequence if cancelled, so no haptics, result overwrite or navigation follow.
        const stageDelays = [1500, 1700, 1600, 1200];
        for (let i = 0; i < stageDelays.length; i++) {
          await new Promise((r) => setTimeout(r, stageDelays[i]));
          if (controller.signal.aborted) return;
          if (i < 3) setStageIndex(i + 1);
        }

        // Crossfade background to the scenario photo as analysis completes
        if (scenario.data?.best_guess) {
          setActivePlace({
            place_id: scenario.primaryPlaceId,
            name: scenario.data.best_guess.name,
            city: scenario.data.best_guess.city,
            region: scenario.data.best_guess.region,
            country: scenario.data.best_guess.country,
            heroPhotoUrl: null,
          });
        }

        hapticFeedback.success();
        setIsLoading(false);
        analysisStore.setAnalysisResult(scenario.data, targetUrl);

        router.replace({
          pathname: '/analyze/results',
          params: { url: targetUrl, isDemo: 'true' },
        });
        return;
      }

      const response = await travelAiApi.analyzeReel(targetUrl, {
        signal: controller.signal,
      });

      // Handle application-level failure where HTTP = 200 but success = false
      if (!response.success) {
        hapticFeedback.medium();
        const errorDetail =
          response.error || 'No verified destination could be resolved from this Reel.';
        setErrorTitle(
          errorDetail.includes('No destination') || errorDetail.includes('unresolved')
            ? 'Destination Unresolved'
            : 'Analysis Incomplete'
        );
        setErrorMessage(errorDetail);
        setIsLoading(false);
        return;
      }

      // Check if destination could not be identified
      if (!response.best_guess || !response.best_guess.name) {
        hapticFeedback.medium();
        setErrorTitle('Destination Unresolved');
        setErrorMessage(
          response.error ||
            'We analyzed this reel, but could not detect definitive geographic coordinates or confirmed landmarks. Try another reel with recognizable scenery.'
        );
        setIsLoading(false);
        return;
      }

      // Successful destination match -> navigate to Results
      hapticFeedback.success();
      setIsLoading(false);

      // Automatically persist successful analysis to cloud history for authenticated users (non-blocking)
      saveAnalysisToCloudHistory(response, targetUrl).catch((historyErr) => {
        if (__DEV__) {
          console.warn('[Processing] Background cloud history persistence warning:', historyErr);
        }
      });

      router.replace({
        pathname: '/analyze/results',
        params: { url: targetUrl },
      });
    } catch (err: unknown) {
      const errObj = err as Error | undefined;
      if (errObj?.name === 'AbortError' || errObj?.message === 'Request cancelled') {
        return;
      }

      hapticFeedback.medium();
      if (__DEV__) {
        console.warn('[PROCESSING] Analysis failed:', err);
      }
      const classification = classifyError(err);
      setErrorTitle(classification.title);
      setErrorMessage(classification.message);
      setIsLoading(false);
    } finally {
      isAnalyzingRef.current = false;
    }
  }, [resetActivePlace, setActivePlace, scenarioId]);

  useEffect(() => {
    if (!url) {
      setErrorTitle('No Reel URL Provided');
      setErrorMessage('Please return to the Analyze screen and paste an Instagram Reel URL.');
      setIsLoading(false);
      return;
    }

    runAnalysis(url);

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [url, runAnalysis]);

  // Elapsed timer and realistic honest semantic stage transitions (no fake percentages)
  useEffect(() => {
    if (!isLoading) return;

    const timerInterval = setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        // Map elapsed seconds to semantic stages; only ever move forward (demo runs advance faster).
        const byTime = next < 8 ? 0 : next < 20 ? 1 : next < 38 ? 2 : 3;
        setStageIndex((current) => Math.max(current, byTime));
        return next;
      });
    }, 1000);

    return () => {
      clearInterval(timerInterval);
    };
  }, [isLoading]);

  const handleCancel = useCallback(() => {
    isAnalyzingRef.current = false;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    analysisStore.clearAnalysisResult();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({
        pathname: '/(tabs)',
        params: url ? { preserveUrl: url } : undefined,
      });
    }
  }, [url]);

  useBackNavigation('/(tabs)', handleCancel);

  const handleRetry = () => {
    if (url) {
      runAnalysis(url);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  // Reassurance notice triggers at 35s per rule
  const isLongRunning = elapsedSeconds >= 35;

  return (
    <AtmosphereBackground>
      {/* Even dim over the photo so the minimal text stays legible on any image */}
      <View style={styles.dim} pointerEvents="none" />
      <ProcessingHeader onCancel={handleCancel} />

      {isLoading ? (
        <View style={styles.center}>
          <ProcessingStatus stageIndex={stageIndex} isLongRunning={isLongRunning} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.errorContent} showsVerticalScrollIndicator={false}>
          <ProcessingError
            title={errorTitle}
            message={errorMessage || 'An error occurred during analysis.'}
            onRetry={handleRetry}
            onCancel={handleCancel}
          />
        </ScrollView>
      )}

      {/* The Reel being analyzed, as quiet text so it never competes with the status */}
      {url ? (
        <View style={[styles.source, { paddingBottom: Math.max(insets.bottom, Spacing.base) + Spacing.sm }]}>
          <Ionicons name="logo-instagram" size={13} color={Colors.textSecondary} />
          <Text numberOfLines={1} style={styles.sourceText}>
            {shortenReelUrl(url)}
            {isDemoMode ? '  ·  Demo' : ''}
          </Text>
        </View>
      ) : null}
    </AtmosphereBackground>
  );
}

const styles = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 11, 14, 0.5)',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    // Sit slightly above true centre: optical centre, and clear of the source line.
    paddingBottom: Spacing.huge,
  },
  errorContent: {
    flexGrow: 1,
    paddingBottom: 96,
  },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: Spacing.xl,
  },
  sourceText: {
    flexShrink: 1,
    fontFamily: Fonts.sansRegular,
    fontSize: 12,
    color: Colors.textSecondary,
  },
});
