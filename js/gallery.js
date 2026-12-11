// Photo/video/gif gallery for the current child, grouped by how old they were when each one was
// taken (not upload date) -- so photos uploaded out of order still land in the right age group.
const Gallery = (() => {
  const $ = (id) => document.getElementById(id);
  let currentChild = null;

  function ageLabel(birthdate, takenAt) {
    if (!birthdate) return 'Undated';
    const b = new Date(birthdate + 'T00:00:00');
    const t = new Date(takenAt + 'T00:00:00');
    let years = t.getFullYear() - b.getFullYear();
    const hadBirthdayYet = (t.getMonth() > b.getMonth()) || (t.getMonth() === b.getMonth() && t.getDate() >= b.getDate());
    if (!hadBirthdayYet) years -= 1;
    if (years < 0) return 'Before Birth';
    if (years === 0) return 'Under 1 year';
    return `${years}-${years + 1} years`;
  }
  function ageSortKey(birthdate, takenAt) {
    if (!birthdate) return 9999;
    const b = new Date(birthdate + 'T00:00:00');
    const t = new Date(takenAt + 'T00:00:00');
    let years = t.getFullYear() - b.getFullYear();
    const hadBirthdayYet = (t.getMonth() > b.getMonth()) || (t.getMonth() === b.getMonth() && t.getDate() >= b.getDate());
    if (!hadBirthdayYet) years -= 1;
    return years;
  }

  function renderThumb(media) {
    const url = Storage.publicUrl('media', media.storage_path);
    const cell = document.createElement('a');
    cell.className = 'gallery-thumb';
    cell.href = url;
    cell.target = '_blank';
    cell.rel = 'noopener';
    if (media.type === 'video') {
      cell.innerHTML = `<video src="${url}" muted></video><span class="thumb-badge">▶</span>`;
    } else {
      cell.innerHTML = `<img src="${url}" alt="${media.caption || ''}" loading="lazy">`;
      if (media.type === 'gif') cell.innerHTML += '<span class="thumb-badge">GIF</span>';
    }
    return cell;
  }

  async function load(child) {
    currentChild = child;
    const container = $('gallery-groups');
    container.innerHTML = '';
    if (!child) return;

    const { data, error } = await supabaseClient
      .from('media').select('*').eq('child_id', child.id).order('taken_at', { ascending: true });
    if (error) { console.error('[Gallery] load failed:', error); return; }
    const media = data || [];

    if (media.length === 0) {
      container.innerHTML = '<p class="empty-hint">No photos or videos yet.</p>';
      return;
    }

    const groups = {};
    media.forEach((m) => {
      const label = ageLabel(child.birthdate, m.taken_at);
      (groups[label] = groups[label] || []).push(m);
    });
    const labels = Object.keys(groups).sort((a, b) => {
      const sample = (l) => ageSortKey(child.birthdate, groups[l][0].taken_at);
      return sample(a) - sample(b);
    });

    labels.forEach((label) => {
      const heading = document.createElement('h3');
      heading.className = 'age-heading';
      heading.textContent = label;
      container.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'gallery-grid';
      groups[label].forEach((m) => grid.appendChild(renderThumb(m)));
      container.appendChild(grid);
    });
  }

  async function uploadToGallery() {
    const familyId = FamilyAuth.getFamilyId();
    const file = $('gallery-upload-file').files[0];
    const takenAt = $('gallery-upload-date').value || new Date().toISOString().slice(0, 10);
    if (!currentChild || !file) return;
    const mime = file.type;
    const type = mime === 'image/gif' ? 'gif' : (mime.startsWith('video') ? 'video' : 'photo');
    try {
      const uploaded = await Storage.upload('media', familyId, file);
      const { error } = await supabaseClient.from('media').insert({
        family_id: familyId, child_id: currentChild.id, type, storage_path: uploaded.path, taken_at: takenAt,
      });
      if (error) throw error;
      $('gallery-upload-file').value = '';
      await load(currentChild);
    } catch (err) {
      alert(`Upload failed: ${err.message}`);
    }
  }

  function init() {
    $('gallery-upload-btn').addEventListener('click', uploadToGallery);
  }

  return { init, load, ageYear: ageSortKey };
})();

Gallery.init();
