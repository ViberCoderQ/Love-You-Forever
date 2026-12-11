// Backup & Restore: everything this family has created (children, notes, photos, videos,
// gifs, slideshow music) packed into one .zip file -- not just a reference to where it lives in
// Supabase. That matters because the whole point is surviving this app, Netlify, or this
// Supabase project going away over the 10+ years before some notes even unlock: the zip holds
// the actual bytes, so it can be restored into a brand new Supabase project under a fresh copy
// of this same app with nothing lost.
//
// IDs are preserved across export/restore on purpose: a note's body blocks reference media by
// id (see notes.js), so re-inserting every row with its original id means those references stay
// correct automatically, with no remapping step. Restoring uses upsert, so re-running a restore
// (or restoring on top of a partially-restored family) just overwrites matching rows instead of
// duplicating or failing.
const Backup = (() => {
  const FORMAT = 'love-you-foreverr-backup';
  const SCHEMA_VERSION = 1;
  const $ = (id) => document.getElementById(id);

  const MIME_BY_EXT = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
  };
  function extOf(path) { return (path.split('.').pop() || 'bin').toLowerCase(); }
  function mimeFor(ext) { return MIME_BY_EXT[ext] || 'application/octet-stream'; }

  function setProgress(text) {
    const el = $('backup-progress');
    if (el) el.textContent = text || '';
  }
  function setError(text) {
    const el = $('backup-error');
    if (el) el.textContent = text || '';
  }

  async function fetchRows(table, familyId) {
    const { data, error } = await supabaseClient.from(table).select('*').eq('family_id', familyId);
    if (error) throw error;
    return data || [];
  }
  async function fetchBlobBytes(bucket, path) {
    const { data, error } = await supabaseClient.storage.from(bucket).download(path);
    if (error) throw error;
    return new Uint8Array(await data.arrayBuffer());
  }

  // ---------- export ----------

  async function buildBackupZip() {
    const familyId = FamilyAuth.getFamilyId();
    if (!familyId) throw new Error('Sign in first.');

    setProgress('Gathering your data...');
    const { data: familyRow, error: famErr } = await supabaseClient
      .from('families').select('*').eq('id', familyId).single();
    if (famErr) throw famErr;
    const children = await fetchRows('children', familyId);
    const notes = await fetchRows('notes', familyId);
    const media = await fetchRows('media', familyId);
    const tracks = await fetchRows('slideshow_tracks', familyId);

    const zip = new ZipWriter();

    for (let i = 0; i < media.length; i++) {
      const m = media[i];
      setProgress(`Downloading photo/video ${i + 1} of ${media.length}...`);
      zip.add(`media/${m.id}.${extOf(m.storage_path)}`, await fetchBlobBytes('media', m.storage_path));
    }
    for (const c of children) {
      if (!c.avatar_path) continue;
      setProgress(`Downloading ${c.name}'s photo...`);
      zip.add(`avatars/${c.id}.${extOf(c.avatar_path)}`, await fetchBlobBytes('media', c.avatar_path));
    }
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      setProgress(`Downloading music ${i + 1} of ${tracks.length}...`);
      zip.add(`music/${t.id}.${extOf(t.storage_path)}`, await fetchBlobBytes('music', t.storage_path));
    }

    const manifest = {
      format: FORMAT,
      schema_version: SCHEMA_VERSION,
      exported_at: new Date().toISOString(),
      family: { name: familyRow.name },
      children: children.map((c) => ({
        id: c.id, name: c.name, birthdate: c.birthdate,
        avatar_file: c.avatar_path ? `avatars/${c.id}.${extOf(c.avatar_path)}` : null,
      })),
      media: media.map((m) => ({
        id: m.id, child_id: m.child_id, type: m.type, caption: m.caption, taken_at: m.taken_at,
        file: `media/${m.id}.${extOf(m.storage_path)}`,
      })),
      notes: notes.map((n) => ({
        id: n.id, child_id: n.child_id, author_name: n.author_name, title: n.title,
        category: n.category, unlock_date: n.unlock_date, created_at: n.created_at, body: n.body,
      })),
      slideshow_tracks: tracks.map((t) => ({
        id: t.id, child_id: t.child_id, title: t.title, file: `music/${t.id}.${extOf(t.storage_path)}`,
      })),
    };
    zip.add('data.json', new TextEncoder().encode(JSON.stringify(manifest, null, 2)));

    setProgress('Packing it all into one file...');
    const blob = zip.build();
    await supabaseClient.from('families').update({ last_backup_at: new Date().toISOString() }).eq('id', familyId);
    return blob;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function doExport() {
    setError(''); setProgress('');
    try {
      const blob = await buildBackupZip();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `love-you-foreverr-backup-${stamp}.zip`);
      setProgress('Done! Keep this file somewhere safe -- a drive or cloud storage, not just this computer.');
      await refreshLastBackup();
    } catch (err) {
      console.error('[Backup] export failed:', err);
      setProgress('');
      setError(`Backup failed: ${err.message}`);
    }
  }

  // ---------- restore ----------

  async function doRestore() {
    setError(''); setProgress('');
    const file = $('backup-restore-file').files[0];
    if (!file) { setError('Choose a backup .zip file first.'); return; }
    const familyId = FamilyAuth.getFamilyId();
    if (!familyId) { setError('Sign in first.'); return; }
    if (!confirm('Restore will add everything from this backup into the signed-in family account. It will NOT delete anything you\'ve added since. Continue?')) return;

    try {
      setProgress('Reading the backup file...');
      const files = await readZip(await file.arrayBuffer());
      const manifestBytes = files.get('data.json');
      if (!manifestBytes) throw new Error("That file doesn't look like a Love You Foreverr backup.");
      const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
      if (manifest.format !== FORMAT) throw new Error("That file doesn't look like a Love You Foreverr backup.");

      const children = manifest.children || [];
      for (let i = 0; i < children.length; i++) {
        const c = children[i];
        setProgress(`Restoring child ${i + 1} of ${children.length}...`);
        let avatar_path = null;
        if (c.avatar_file && files.has(c.avatar_file)) {
          const ext = extOf(c.avatar_file);
          avatar_path = `${familyId}/restored-avatar-${c.id}.${ext}`;
          await Storage.uploadBytes('media', avatar_path, files.get(c.avatar_file), mimeFor(ext));
        }
        const { error } = await supabaseClient.from('children')
          .upsert({ id: c.id, family_id: familyId, name: c.name, birthdate: c.birthdate, avatar_path });
        if (error) throw error;
      }

      const media = manifest.media || [];
      for (let i = 0; i < media.length; i++) {
        const m = media[i];
        setProgress(`Restoring photo/video ${i + 1} of ${media.length}...`);
        const bytes = files.get(m.file);
        if (!bytes) continue;
        const ext = extOf(m.file);
        const storage_path = `${familyId}/restored-media-${m.id}.${ext}`;
        await Storage.uploadBytes('media', storage_path, bytes, mimeFor(ext));
        const { error } = await supabaseClient.from('media')
          .upsert({ id: m.id, family_id: familyId, child_id: m.child_id, type: m.type, storage_path, caption: m.caption, taken_at: m.taken_at });
        if (error) throw error;
      }

      const notes = manifest.notes || [];
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        setProgress(`Restoring note ${i + 1} of ${notes.length}...`);
        const { error } = await supabaseClient.from('notes')
          .upsert({ id: n.id, family_id: familyId, child_id: n.child_id, author_name: n.author_name, title: n.title, category: n.category, unlock_date: n.unlock_date, body: n.body, created_at: n.created_at });
        if (error) throw error;
      }

      const tracks = manifest.slideshow_tracks || [];
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        setProgress(`Restoring music ${i + 1} of ${tracks.length}...`);
        const bytes = files.get(t.file);
        if (!bytes) continue;
        const ext = extOf(t.file);
        const storage_path = `${familyId}/restored-music-${t.id}.${ext}`;
        await Storage.uploadBytes('music', storage_path, bytes, mimeFor(ext));
        const { error } = await supabaseClient.from('slideshow_tracks')
          .upsert({ id: t.id, family_id: familyId, child_id: t.child_id, title: t.title, storage_path });
        if (error) throw error;
      }

      setProgress('Restore complete! Reloading...');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      console.error('[Backup] restore failed:', err);
      setProgress('');
      setError(`Restore failed: ${err.message}`);
    }
  }

  // ---------- modal ----------

  async function refreshLastBackup() {
    const familyId = FamilyAuth.getFamilyId();
    const el = $('backup-last');
    if (!el || !familyId) return;
    const { data, error } = await supabaseClient.from('families').select('last_backup_at').eq('id', familyId).single();
    if (error) { console.error('[Backup] could not load last backup time:', error); return; }
    el.textContent = data.last_backup_at
      ? `Last backup: ${new Date(data.last_backup_at).toLocaleString()}`
      : 'Last backup: never -- do this before you need it!';
  }

  function openModal() {
    setError(''); setProgress('');
    $('backup-restore-file').value = '';
    $('backup-modal').classList.remove('hidden');
    refreshLastBackup();
  }
  function closeModal() {
    $('backup-modal').classList.add('hidden');
  }

  function init() {
    $('open-backup-btn').addEventListener('click', openModal);
    $('backup-close-btn').addEventListener('click', closeModal);
    $('backup-export-btn').addEventListener('click', doExport);
    $('backup-restore-btn').addEventListener('click', doRestore);
  }

  return { init };
})();

Backup.init();
