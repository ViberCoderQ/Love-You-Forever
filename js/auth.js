// Family Account: the ONE login in this app. Every parent in the house signs into the same
// email/password, same as kid-zone-app's Family Account. Once signed in, the session is kept by
// the Supabase SDK itself (see supabase-client.js) and survives restarts until someone signs out.
//
// First sign-up also creates this family's single `families` row, which every other table
// (children, notes, media, slideshow_tracks) is scoped to via Row Level Security.
const FamilyAuth = (() => {
  const $ = (id) => document.getElementById(id);

  let currentFamily = null; // { id, name } once signed in, else null
  let readyResolve;
  const readyPromise = new Promise((r) => { readyResolve = r; });
  const changeListeners = [];

  function getFamilyId() {
    return currentFamily ? currentFamily.id : null;
  }

  function onChange(cb) {
    changeListeners.push(cb);
  }
  function notifyChange() {
    readyResolve();
    changeListeners.forEach((cb) => { try { cb(getFamilyId()); } catch (err) { console.error('[FamilyAuth] onChange listener failed:', err); } });
  }

  function showError(message) {
    const el = $('auth-error');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
  }

  function renderSignedOut() {
    currentFamily = null;
    $('auth-signed-out').classList.remove('hidden');
    $('auth-signed-in').classList.add('hidden');
    notifyChange();
  }

  function renderSignedIn(user, family) {
    currentFamily = family;
    showError('');
    $('auth-signed-out').classList.add('hidden');
    $('auth-signed-in').classList.remove('hidden');
    notifyChange();
  }

  // Finds this family's row, creating it the first time anyone ever signs in. onAuthStateChange
  // can fire twice for one brand-new sign-up (once from signUp() itself, once from the listener),
  // so if the insert loses that race (23505 = unique_violation on owner_id), just re-select.
  async function ensureFamilyRow(user) {
    const { data: existing, error: selErr } = await supabaseClient
      .from('families').select('id, name').eq('owner_id', user.id).maybeSingle();
    if (selErr) throw selErr;
    if (existing) return existing;
    const { data: created, error: insErr } = await supabaseClient
      .from('families').insert({ owner_id: user.id }).select('id, name').single();
    if (!insErr) return created;
    if (insErr.code === '23505') {
      const { data: retry, error: retryErr } = await supabaseClient
        .from('families').select('id, name').eq('owner_id', user.id).single();
      if (retryErr) throw retryErr;
      return retry;
    }
    throw insErr;
  }

  async function handleSignedIn(user) {
    try {
      const family = await ensureFamilyRow(user);
      renderSignedIn(user, family);
    } catch (err) {
      console.error('[FamilyAuth] could not load/create family row:', err);
      showError("Signed in, but couldn't set up the family account. Check your connection and try again.");
      currentFamily = null;
      notifyChange();
    }
  }

  async function signUp() {
    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    if (!email || !password) { showError('Enter an email and password first.'); return; }
    if (password.length < 6) { showError('Password needs to be at least 6 characters.'); return; }
    showError('');
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) { showError(error.message); return; }
    if (!data.session) {
      showError('Account created! Check that email to confirm it, then come back and sign in.');
      return;
    }
  }

  async function signIn() {
    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    if (!email || !password) { showError('Enter your email and password.'); return; }
    showError('');
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) { showError(error.message); return; }
  }

  async function signOut() {
    await supabaseClient.auth.signOut();
    renderSignedOut();
  }

  async function init() {
    $('auth-signup-btn').addEventListener('click', signUp);
    $('auth-signin-btn').addEventListener('click', signIn);
    $('auth-signout-btn').addEventListener('click', signOut);

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session && session.user) await handleSignedIn(session.user);
    else renderSignedOut();

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (session && session.user) handleSignedIn(session.user);
      else renderSignedOut();
    });
  }

  return { init, getFamilyId, onChange, get ready() { return readyPromise; } };
})();

FamilyAuth.init();
