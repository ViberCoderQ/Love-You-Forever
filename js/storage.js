// Shared helper for uploading files into Supabase Storage and getting back a public URL.
// Used by children.js (avatars), notes.js (inline photos/videos/gifs), and slideshow.js (music).
const Storage = (() => {
  async function upload(bucket, familyId, file) {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
    const path = `${familyId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabaseClient.storage.from(bucket).upload(path, file);
    if (error) throw error;
    const { data } = supabaseClient.storage.from(bucket).getPublicUrl(path);
    return { path, url: data.publicUrl };
  }

  function publicUrl(bucket, path) {
    return supabaseClient.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  // Uploads raw bytes to an exact path, overwriting whatever's already there. Used by backup.js
  // when restoring, since a restore re-uses the original file's id in the path and should be
  // safe to re-run (e.g. if it's interrupted partway through and started again).
  async function uploadBytes(bucket, path, bytes, contentType) {
    const blob = new Blob([bytes], { type: contentType });
    const { error } = await supabaseClient.storage.from(bucket).upload(path, blob, { upsert: true, contentType });
    if (error) throw error;
    return path;
  }

  return { upload, publicUrl, uploadBytes };
})();
