import { supabase } from './client';

export async function deleteAccount(): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ ok: true }>('delete-account', {
    method: 'POST',
  });
  if (error || data?.ok !== true) {
    throw new Error('Could not delete your account. Please try again.');
  }

  // AuthProvider clears the saved-places and history caches on SIGNED_OUT.
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
  if (signOutError) {
    throw new Error('Your account was deleted, but this device could not sign out.');
  }
}
