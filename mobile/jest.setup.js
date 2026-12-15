// The Supabase singleton reads its configuration when it is imported.
delete process.env.EXPO_PUBLIC_SUPABASE_URL;
delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
