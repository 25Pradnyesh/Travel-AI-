/**
 * Travel AI Mobile — Supabase OAuth Service (Stages 3 & 4)
 *
 * Implements Google and Apple OAuth authentication via Supabase Auth using:
 * - `expo-web-browser` for secure in-app browser authentication sessions
 * - `expo-linking` for deep-link redirect handling
 * - `@supabase/supabase-js` for PKCE/token session establishment and AsyncStorage persistence
 *
 * SECURITY:
 * - Google and Apple Client Secrets, Service IDs, Team IDs, and Private Keys are NEVER
 *   stored in the mobile application. They reside exclusively in the Supabase Dashboard
 *   under Authentication -> Providers -> (Google / Apple).
 * - Mobile client interacts only using the public Supabase URL and publishable/anon key.
 * - Guest mode is preserved across all application paths; authentication is strictly opt-in.
 */

import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Session, User } from '@supabase/supabase-js';
import { toast } from '../toast';
import { supabase, isSupabaseConfigured, getSupabaseConfig } from './client';

// Ensures any pending auth session popups or redirects are completed cleanly
WebBrowser.maybeCompleteAuthSession();

/**
 * Supported third-party OAuth providers.
 */
export type OAuthProvider = 'google' | 'apple';

/**
 * Parsed parameters extracted from an OAuth callback URL.
 */
export interface ParsedAuthTokens {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  error?: string;
  errorDescription?: string;
}

/**
 * Result returned by the OAuth sign-in operations.
 */
export interface AuthResult {
  success: boolean;
  canceled?: boolean;
  unreachable?: boolean;
  error?: string;
  session?: Session | null;
  user?: User | null;
}

/**
 * Mutex guard to prevent duplicate browser launches if tapped repeatedly.
 */
let isOAuthInFlight = false;
let lastAuthError: string | null = null;

export function getLastAuthError(): string | null {
  return lastAuthError;
}

export function setLastAuthError(err: string | null): void {
  lastAuthError = err;
}

export interface SupabaseHealthDetails {
  reachable: boolean;
  status: number | null;
  error: string | null;
  host: string;
  hostResolves: boolean;
  exactRedirectUrl: string;
  standaloneRedirectUrl: string;
}

/**
 * Checks whether the configured Supabase auth health endpoint is reachable.
 * Uses a bounded ~3-second timeout and safely handles DNS failures (NXDOMAIN),
 * connection aborts, and non-200/5xx responses.
 */
export async function checkSupabaseAuthReachability(timeoutMs = 3000): Promise<boolean> {
  const { url, anonKey, isConfigured } = getSupabaseConfig();
  if (!isConfigured || !url) {
    return false;
  }

  const cleanUrl = url.replace(/\/+$/, '');
  const healthUrl = `${cleanUrl}/auth/v1/health`;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(anonKey ? { apikey: anonKey } : {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok || (res.status >= 200 && res.status < 500);
  } catch {
    clearTimeout(timer);
    return false;
  }
}

/**
 * Detailed diagnostic check for __DEV__ panel on Login.
 */
export async function checkSupabaseHealthDetails(timeoutMs = 4000): Promise<SupabaseHealthDetails> {
  const { url, anonKey, isConfigured } = getSupabaseConfig();
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    host = url;
  }

  const exactRedirectUrl = Linking.createURL('auth/callback', { scheme: 'travelai' });
  const standaloneRedirectUrl = 'travelai://auth/callback';

  if (!isConfigured || !url) {
    return {
      reachable: false,
      status: null,
      error: 'Supabase credentials not configured in environment',
      host: host || 'Not set',
      hostResolves: false,
      exactRedirectUrl,
      standaloneRedirectUrl,
    };
  }

  const cleanUrl = url.replace(/\/+$/, '');
  const healthUrl = `${cleanUrl}/auth/v1/health`;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(anonKey ? { apikey: anonKey } : {}),
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return {
      reachable: res.ok || (res.status >= 200 && res.status < 500),
      status: res.status,
      error: res.ok ? null : `HTTP ${res.status}`,
      host,
      hostResolves: true,
      exactRedirectUrl,
      standaloneRedirectUrl,
    };
  } catch (err: any) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    const isDnsError =
      msg.toLowerCase().includes('network request failed') ||
      msg.toLowerCase().includes('nxdomain') ||
      msg.toLowerCase().includes('failed to fetch');
    return {
      reachable: false,
      status: null,
      error: isDnsError ? 'DNS NXDOMAIN / Network Failed' : msg,
      host,
      hostResolves: false,
      exactRedirectUrl,
      standaloneRedirectUrl,
    };
  }
}

/**
 * Generates the canonical deep-link redirect URL for Supabase OAuth callbacks.
 * Returns `travelai://auth/callback` in standalone/production builds or the
 * corresponding Expo development URL in local dev.
 */
export function getAuthRedirectUrl(): string {
  return Linking.createURL('auth/callback', { scheme: 'travelai' });
}

/**
 * Parses query parameters and hash fragments from an OAuth redirect URL.
 * Handles both PKCE code grant (`?code=...`) and implicit token grant (`#access_token=...`).
 */
export function parseAuthUrl(url: string): ParsedAuthTokens {
  const result: ParsedAuthTokens = {};

  if (!url || typeof url !== 'string') {
    return result;
  }

  const queryIndex = url.indexOf('?');
  const hashIndex = url.indexOf('#');

  let queryString = '';
  let hashString = '';

  if (queryIndex !== -1) {
    if (hashIndex !== -1 && hashIndex > queryIndex) {
      queryString = url.substring(queryIndex + 1, hashIndex);
      hashString = url.substring(hashIndex + 1);
    } else {
      queryString = url.substring(queryIndex + 1);
    }
  } else if (hashIndex !== -1) {
    hashString = url.substring(hashIndex + 1);
  }

  const parseKeyValuePairs = (paramStr: string) => {
    if (!paramStr) return;
    const pairs = paramStr.split('&');
    for (const pair of pairs) {
      if (!pair) continue;
      const [rawKey, ...valueParts] = pair.split('=');
      if (!rawKey) continue;
      const key = decodeURIComponent(rawKey.trim());
      const rawVal = valueParts.join('=');
      const val = decodeURIComponent((rawVal || '').replace(/\+/g, ' '));

      if (key === 'code') result.code = val;
      if (key === 'access_token') result.accessToken = val;
      if (key === 'refresh_token') result.refreshToken = val;
      if (key === 'error') result.error = val;
      if (key === 'error_description') result.errorDescription = val;
    }
  };

  parseKeyValuePairs(queryString);
  parseKeyValuePairs(hashString);

  return result;
}

/**
 * Processes an OAuth redirect URL, exchanges the authorization code or sets the session tokens,
 * and establishes the active session in the Supabase client.
 */
const codeExchanges = new Map<string, ReturnType<typeof supabase.auth.exchangeCodeForSession>>();

export async function handleAuthRedirect(url: string): Promise<Session | null> {
  console.log('[AUTH:OAuth] Step 5: Parsing redirect URL'); // never log the URL: it can carry tokens
  const { code, accessToken, refreshToken, error, errorDescription } = parseAuthUrl(url);

  if (error) {
    console.error('[AUTH:OAuth] OAuth provider returned error:', error, errorDescription);
    throw new Error(errorDescription || error || 'Authentication was denied by the provider.');
  }

  // 1. PKCE flow: Exchange authorization code for session
  if (code) {
    console.log('[AUTH:OAuth] Step 6: Exchanging authorization code for session via PKCE');
    // The same redirect can reach both the auth-session result and the callback route:
    // share one exchange per code so the second caller gets the same outcome, success or failure.
    let exchange = codeExchanges.get(code);
    if (!exchange) {
      exchange = supabase.auth.exchangeCodeForSession(code);
      codeExchanges.set(code, exchange);
    }
    const { data, error: exchangeError } = await exchange;
    if (exchangeError) {
      console.error('[AUTH:OAuth] Exchange code error:', exchangeError.message);
      throw new Error(`Failed to exchange authorization code: ${exchangeError.message}`);
    }
    console.log('[AUTH:OAuth] Step 7: Session established successfully for user ID:', data.session?.user?.id);
    return data.session;
  }

  // 2. Raw tokens in a deep link are never trusted: anyone can craft such a link to
  // sign the app into their account. Only the PKCE code path above establishes sessions.
  if (accessToken || refreshToken) {
    console.warn('[AUTH:OAuth] Rejected redirect carrying raw tokens (PKCE required)');
    throw new Error('Unsupported sign-in response. Please try signing in again.');
  }

  // Check if session was already picked up by Supabase client
  const { data: currentSessionData } = await supabase.auth.getSession();
  if (currentSessionData.session) {
    console.log('[AUTH:OAuth] Step 7: Active session found in Supabase client for user ID:', currentSessionData.session.user?.id);
    return currentSessionData.session;
  }

  throw new Error('No authentication credentials or session found in redirect URL.');
}

/**
 * Common OAuth sign-in flow for supported providers (Google, Apple).
 *
 * Flow:
 * 1. Verifies Supabase configuration is present.
 * 2. Requests an OAuth authorization URL from Supabase for the specified provider.
 * 3. Launches an in-app browser session using `WebBrowser.openAuthSessionAsync`.
 * 4. Intercepts the `travelai://auth/callback` redirect.
 * 5. Exchanges credentials and persists session into AsyncStorage.
 */
export async function signInWithOAuth(provider: OAuthProvider): Promise<AuthResult> {
  const providerLabel = provider === 'apple' ? 'Apple' : 'Google';

  // Prevent duplicate browser launches if tapped repeatedly
  if (isOAuthInFlight) {
    return {
      success: false,
      canceled: true,
    };
  }

  // 1. Guard against unconfigured Supabase credentials
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error:
        'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env.local.',
    };
  }

  isOAuthInFlight = true;

  try {
    // 2. Reachability preflight check (bounded ~3-second timeout)
    console.log(`[AUTH:OAuth] Step 1: Checking Supabase auth reachability for ${providerLabel}...`);
    const isReachable = await checkSupabaseAuthReachability(3000);
    if (!isReachable) {
      console.warn('[AUTH:OAuth] Supabase reachability check failed (offline or blocked).');
      const unreachableMsg = "Sign-in isn't available right now. You can keep using VAMO as a guest.";
      toast.info(unreachableMsg);
      return {
        success: false,
        unreachable: true,
        error: unreachableMsg,
      };
    }
    console.log('[AUTH:OAuth] Step 1 passed: Supabase auth is reachable.');

    WebBrowser.maybeCompleteAuthSession();

    const redirectUrl = getAuthRedirectUrl();
    console.log(`[AUTH:OAuth] Step 2: Preparing OAuth request for ${providerLabel}. Redirect URL:`, redirectUrl);

    const options: {
      redirectTo: string;
      skipBrowserRedirect: boolean;
      queryParams?: Record<string, string>;
    } = {
      redirectTo: redirectUrl,
      skipBrowserRedirect: true,
    };

    if (provider === 'google') {
      options.queryParams = {
        access_type: 'offline',
        prompt: 'consent',
      };
    }

    // 3. Request authorization URL from Supabase
    console.log('[AUTH:OAuth] Step 2b: Calling supabase.auth.signInWithOAuth with skipBrowserRedirect=true');
    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options,
    });

    if (oauthError) {
      console.error('[AUTH:OAuth] signInWithOAuth returned error:', oauthError);
      const err = oauthError.message || `Failed to initialize ${providerLabel} OAuth session.`;
      setLastAuthError(err);
      return {
        success: false,
        error: err,
      };
    }

    if (!data?.url) {
      const err = `Supabase did not return an authorization URL. Check that the ${providerLabel} provider is enabled in the Supabase Dashboard.`;
      console.error('[AUTH:OAuth]', err);
      setLastAuthError(err);
      return {
        success: false,
        error: err,
      };
    }

    // 4. Open browser auth session
    console.log('[AUTH:OAuth] Step 3: Launching WebBrowser.openAuthSessionAsync');
    const authSessionResult = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
    console.log('[AUTH:OAuth] Step 4: WebBrowser session finished with result type:', authSessionResult.type);

    // 5. Handle user cancellation or dismissal
    if (authSessionResult.type === 'cancel' || authSessionResult.type === 'dismiss') {
      console.log('[AUTH:OAuth] User dismissed or canceled authentication window.');
      return {
        success: false,
        canceled: true,
      };
    }

    // 6. Handle successful browser redirect
    if (authSessionResult.type === 'success' && authSessionResult.url) {
      console.log('[AUTH:OAuth] Step 4 passed: Redirect URL captured');
      const session = await handleAuthRedirect(authSessionResult.url);
      setLastAuthError(null);
      // Never log the email: console output becomes Sentry breadcrumbs.
      console.log('[AUTH:OAuth] Step 7: Sign-in complete');
      return {
        success: true,
        session,
        user: session?.user ?? null,
      };
    }

    const browserClosedErr = 'Authentication browser window was closed without completing sign-in.';
    setLastAuthError(browserClosedErr);
    return {
      success: false,
      error: browserClosedErr,
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : `${providerLabel} sign-in encountered an unexpected error.`;
    console.error(`[AUTH:OAuth] ${providerLabel} sign-in exception:`, message);
    setLastAuthError(message);
    return {
      success: false,
      error: message,
    };
  } finally {
    isOAuthInFlight = false;
  }
}

/**
 * Initiates Google OAuth sign-in flow.
 */
export async function signInWithGoogle(): Promise<AuthResult> {
  return signInWithOAuth('google');
}

/**
 * Initiates Apple OAuth sign-in flow.
 */
export async function signInWithApple(): Promise<AuthResult> {
  return signInWithOAuth('apple');
}

/**
 * Signs the user out of their Supabase session and clears persisted tokens.
 */
export async function signOut(): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to sign out.';
    return { success: false, error: message };
  }
}

/**
 * Returns the currently active session from the Supabase client or local storage.
 */
export async function getAuthSession(): Promise<Session | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session;
  } catch {
    return null;
  }
}

/**
 * Returns the currently authenticated user or null.
 */
export async function getAuthUser(): Promise<User | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user;
  } catch {
    return null;
  }
}
