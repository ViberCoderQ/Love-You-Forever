// Birthday slideshow: pick a birthday year for the current child, play through that year's
// photos/videos full-screen with a parent-chosen music track looping underneath.
const Slideshow = (() => {
  const $ = (id) => document.getElementById(id);
  let currentChild = null;
  let tracks = [];
  let playTimer = null;

  async function loadYearOptions() {
    const sel = $('slideshow-year-select');
    sel.innerHTML = '';
    if (!currentChild) return;
    const { data, error } = await supabaseClient
      .from('media').select('taken_at').eq('child_id', currentChild.id);
    if (error) { console.error('[Slideshow] media load failed:', error); return; }
    const years = new Set((data || []).map((m) => Gallery.ageYear(currentChild.birthdate, m.taken_at)));
    const sorted = Array.from(years).filter((y) => y >= 0 && y < 999).sort((a, b) => a - b);
    sorted.forEach((y) => {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y === 0 ? 'Under 1 year (first birthday)' : `${y}-${y + 1} years (${y + 1}${ordinal(y + 1)} birthday)`;
      sel.appendChild(opt);
    });
  }
  function ordinal(n) {
    if (n % 100 >= 11 && n % 100 <= 13) return 'th';
    switch (n % 10) { case 1: return 'st'; case 2: return 'nd'; case 3: return 'rd'; default: return 'th'; }
  }

  async function loadTracks() {
    const sel = $('slideshow-track-select');
    sel.innerHTML = '<option value="">No music</option>';
    if (!currentChild) return;
    const { data, error } = await supabaseClient
      .from('slideshow_tracks').select('*').eq('child_id', currentChild.id).order('created_at', { ascending: false });
    if (error) { console.error('[Slideshow] tracks load failed:', error); return; }
    tracks = data || [];
    tracks.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.title || 'Untitled track';
      sel.appendChild(opt);
    });
  }

  async function uploadTrack() {
    const familyId = FamilyAuth.getFamilyId();
    const file = $('slideshow-track-file').files[0];
    if (!currentChild || !file) return;
    try {
      const uploaded = await Storage.upload('music', familyId, file);
      const { error } = await supabaseClient.from('slideshow_tracks').insert({
        family_id: familyId, child_id: currentChild.id, title: file.name, storage_path: uploaded.path,
      });
      if (error) throw error;
      $('slideshow-track-file').value = '';
      await loadTracks();
    } catch (err) {
      alert(`Music upload failed: ${err.message}`);
    }
  }

  async function start() {
    const year = Number($('slideshow-year-select').value);
    if (Number.isNaN(year)) { alert('Add some photos for this child first.'); return; }
    const { data, error } = await supabaseClient
      .from('media').select('*').eq('child_id', currentChild.id).order('taken_at', { ascending: true });
    if (error) { console.error('[Slideshow] load failed:', error); return; }
    const items = (data || []).filter((m) => Gallery.ageYear(currentChild.birthdate, m.taken_at) === year);
    if (items.length === 0) { alert('No photos or videos found for that birthday year.'); return; }

    const trackId = $('slideshow-track-select').value;
    const track = tracks.find((t) => t.id === trackId);
    const audio = $('slideshow-audio');
    if (track) {
      audio.src = Storage.publicUrl('music', track.storage_path);
      audio.loop = true;
      audio.play().catch(() => {});
    } else {
      audio.pause();
      audio.removeAttribute('src');
    }

    $('slideshow-player').classList.remove('hidden');
    let i = 0;
    const stage = $('slideshow-stage');

    function showNext() {
      stage.innerHTML = '';
      const item = items[i % items.length];
      const url = Storage.publicUrl('media', item.storage_path);
      clearTimeout(playTimer);
      if (item.type === 'video') {
        const v = document.createElement('video');
        v.src = url; v.autoplay = true; v.muted = true; v.className = 'slideshow-media';
        v.addEventListener('ended', advance);
        stage.appendChild(v);
      } else {
        const img = document.createElement('img');
        img.src = url; img.className = 'slideshow-media';
        stage.appendChild(img);
        playTimer = setTimeout(advance, 4000);
      }
      i += 1;
    }
    function advance() { showNext(); }
    showNext();
  }

  function stop() {
    clearTimeout(playTimer);
    $('slideshow-player').classList.add('hidden');
    $('slideshow-stage').innerHTML = '';
    const audio = $('slideshow-audio');
    audio.pause();
    audio.removeAttribute('src');
  }

  async function load(child) {
    currentChild = child;
    if (!child) return;
    await Promise.all([loadYearOptions(), loadTracks()]);
  }

  function init() {
    $('slideshow-upload-track-btn').addEventListener('click', uploadTrack);
    $('slideshow-start-btn').addEventListener('click', start);
    $('slideshow-exit-btn').addEventListener('click', stop);
  }

  return { init, load };
})();

Slideshow.init();
