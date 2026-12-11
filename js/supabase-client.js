// One shared connection to the family's cloud data, created once and reused everywhere.
// The session (who's signed in) is kept in localStorage by the Supabase SDK itself.
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'love-you-foreverr.supabase-auth',
  },
});
