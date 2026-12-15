import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './client';

export const instagramTokenPattern = /^[a-f0-9]{64}$/;
const pendingLinkLifetime = 15 * 60_000;
let pendingLink: { token: string; expiresAt: number } | null = null;

export function setPendingInstagramLink(token: string): void {
  pendingLink = { token, expiresAt: Date.now() + pendingLinkLifetime };
}

export function getPendingInstagramLink(): string | null {
  if (pendingLink && pendingLink.expiresAt <= Date.now()) clearPendingInstagramLink();
  return pendingLink?.token ?? null;
}

export function clearPendingInstagramLink(): void {
  pendingLink = null;
}

export async function linkInstagram(token: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ ok: true }>('instagram-link', {
    body: { token },
  });
  if (error instanceof FunctionsHttpError) {
    if (error.context.status === 401) throw new Error('Sign in to VAMO and open the link again.');
    if (error.context.status === 410) {
      throw new Error('This link has expired or was already used. Ask for a new link in Instagram.');
    }
    if (error.context.status === 400) {
      const body = await error.context.json().catch(() => null);
      if (typeof body?.error === 'string') throw new Error(body.error);
    }
  }
  if (error || data?.ok !== true) throw new Error('Could not connect Instagram. Please try again.');
}

export async function unlinkInstagram(): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ ok: true }>('instagram-link', {
    method: 'DELETE',
  });
  if (error || data?.ok !== true) throw new Error('Could not disconnect Instagram. Please try again.');
}

export async function isInstagramLinked(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('instagram_links')
    .select('linked_at').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Could not check the Instagram connection.');
  return data !== null;
}
