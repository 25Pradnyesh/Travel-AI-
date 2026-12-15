import type { ComponentType } from 'react';
import * as Sentry from '@sentry/react-native';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

// Crash reporting is off unless a DSN is configured for the build (EAS environment).
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_APP_ENV ?? (__DEV__ ? 'development' : 'production'),
    sendDefaultPii: false,
    tracesSampleRate: 0,
    enabled: !__DEV__,
  });
}

export const isCrashReportingEnabled = Boolean(dsn);
/** Wraps the root component only when Sentry is initialised. */
export const withCrashReporting = (component: ComponentType<Record<string, unknown>>) =>
  dsn ? Sentry.wrap(component) : component;
