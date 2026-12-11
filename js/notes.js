// Notes: the letters/milestones/etc written to a child. Each note's body is an ordered list of
// blocks (text or media) so photos/videos/gifs can sit anywhere in the note, not just attached at
// the end -- reorder a block with the up/down arrows to move a photo partway through the text.
const Notes = (() => {
  const $ = (id) => document.getElementById(id);

  let currentChild = null;
  let notesList = [];
  let mediaMap = {}; // media.id -> media row, for every media block referenced by a loaded note
  let sortMode = 'chrono'; // 'chrono' | 'category'
  let editorBlocks = []; // in-memory blocks while the note editor is open
  let editingNoteId = null;

  function daysUntil(dateStr) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    return Math.ceil((target - today) / 86400000);
  }
  function isLocked(note) {
    return !!note.unlock_date && daysUntil(note.unlock_date) > 0;
  }

  // ---------- loading & rendering the timeline ----------

  async function loadAndRender(child) {
    currentChild = child;
    const list = $('timeline-list');
    if (!child) { list.innerHTML = ''; return; }

    const { data, error } = await supabaseClient
      .from('notes').select('*').eq('child_id', child.id).order('created_at', { ascending: false });
    if (error) { console.error('[Notes] load failed:', error); return; }
    notesList = data || [];

    const mediaIds = new Set();
    notesList.forEach((n) => (n.body || []).forEach((b) => { if (b.type === 'media') mediaIds.add(b.media_id); }));
    if (mediaIds.size > 0) {
      const { data: mediaRows, error: mediaErr } = await supabaseClient
        .from('media').select('*').in('id', Array.from(mediaIds));
      if (mediaErr) console.error('[Notes] media load failed:', mediaErr);
      mediaMap = {};
      (mediaRows || []).forEach((m) => { mediaMap[m.id] = m; });
    } else {
      mediaMap = {};
    }

    render();
  }

  function render() {
    const list = $('timeline-list');
    list.innerHTML = '';
    if (notesList.length === 0) {
      list.innerHTML = '<p class="empty-hint">No notes yet. Write the first one for ' + (currentChild ? currentChild.name : 'this child') + '.</p>';
      return;
    }

    if (sortMode === 'chrono') {
      notesList.forEach((n) => list.appendChild(renderNoteCard(n)));
    } else {
      const groups = {};
      NOTE_CATEGORIES.forEach((c) => (groups[c] = []));
      notesList.forEach((n) => { (groups[n.category] = groups[n.category] || []).push(n); });
      NOTE_CATEGORIES.forEach((cat) => {
        if (!groups[cat] || groups[cat].length === 0) return;
        const heading = document.createElement('h3');
        heading.className = 'category-heading';
        heading.textContent = cat;
        list.appendChild(heading);
        groups[cat].forEach((n) => list.appendChild(renderNoteCard(n)));
      });
    }
  }

  function renderMediaTag(media) {
    const url = Storage.publicUrl('media', media.storage_path);
    if (media.type === 'video') {
      const v = document.createElement('video');
      v.src = url; v.controls = true; v.className = 'note-media';
      return v;
    }
    const img = document.createElement('img');
    img.src = url; img.alt = media.caption || ''; img.className = 'note-media';
    return img;
  }

  function renderNoteCard(note) {
    const card = document.createElement('article');
    card.className = 'note-card';

    if (isLocked(note)) {
      card.classList.add('sealed');
      const left = daysUntil(note.unlock_date);
      card.innerHTML = `
        <div class="note-card-header">
          <span class="category-badge">${note.category}</span>
          <span class="seal-icon">🔒</span>
        </div>
        <p class="sealed-text">This note is sealed until <strong>${note.unlock_date}</strong> (${left} day${left === 1 ? '' : 's'} to go).</p>`;
      return card;
    }

    const header = document.createElement('div');
    header.className = 'note-card-header';
    header.innerHTML = `
      <span class="category-badge">${note.category}</span>
      <span class="note-date">${new Date(note.created_at).toLocaleDateString()}</span>`;
    card.appendChild(header);

    if (note.title) {
      const h = document.createElement('h3');
      h.className = 'note-title';
      h.textContent = note.title;
      card.appendChild(h);
    }

    const body = document.createElement('div');
    body.className = 'note-body';
    (note.body || []).forEach((block) => {
      if (block.type === 'text') {
        const p = document.createElement('p');
        p.textContent = block.text;
        body.appendChild(p);
      } else if (block.type === 'media') {
        const media = mediaMap[block.media_id];
        if (media) body.appendChild(renderMediaTag(media));
      }
    });
    card.appendChild(body);

    if (note.author_name) {
      const sig = document.createElement('p');
      sig.className = 'note-signature';
      sig.textContent = `— ${note.author_name}`;
      card.appendChild(sig);
    }

    const actions = document.createElement('div');
    actions.className = 'note-card-actions';
    const editBtn = document.createElement('button');
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openEditor(note));
    actions.appendChild(editBtn);
    card.appendChild(actions);

    return card;
  }

  // ---------- note editor ----------

  function blockPreviewUrl(block) {
    if (block.file) return URL.createObjectURL(block.file);
    if (block.existingMediaId && mediaMap[block.existingMediaId]) return Storage.publicUrl('media', mediaMap[block.existingMediaId].storage_path);
    return '';
  }

  function renderEditorBlocks() {
    const container = $('note-blocks');
    container.innerHTML = '';
    editorBlocks.forEach((block, i) => {
      const row = document.createElement('div');
      row.className = 'block-row';

      let field;
      if (block.type === 'text') {
        field = document.createElement('textarea');
        field.className = 'block-text';
        field.value = block.text || '';
        field.placeholder = 'Write here...';
        field.addEventListener('input', (e) => { block.text = e.target.value; });
      } else {
        field = document.createElement('div');
        field.className = 'block-media-preview';
        const url = blockPreviewUrl(block);
        if (block.mediaType === 'video') {
          field.innerHTML = url ? `<video src="${url}" controls class="note-media"></video>` : '<span>(choose a video below)</span>';
        } else {
          field.innerHTML = url ? `<img src="${url}" class="note-media">` : `<span>(choose a ${block.mediaType} below)</span>`;
        }
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = block.mediaType === 'video' ? 'video/*' : (block.mediaType === 'gif' ? 'image/gif' : 'image/*');
        fileInput.addEventListener('change', (e) => {
          block.file = e.target.files[0] || null;
          block.existingMediaId = null;
          renderEditorBlocks();
        });
        field.appendChild(fileInput);
      }

      const controls = document.createElement('div');
      controls.className = 'block-controls';
      const upBtn = document.createElement('button'); upBtn.textContent = '↑';
      upBtn.disabled = i === 0;
      upBtn.addEventListener('click', () => { [editorBlocks[i - 1], editorBlocks[i]] = [editorBlocks[i], editorBlocks[i - 1]]; renderEditorBlocks(); });
      const downBtn = document.createElement('button'); downBtn.textContent = '↓';
      downBtn.disabled = i === editorBlocks.length - 1;
      downBtn.addEventListener('click', () => { [editorBlocks[i + 1], editorBlocks[i]] = [editorBlocks[i], editorBlocks[i + 1]]; renderEditorBlocks(); });
      const removeBtn = document.createElement('button'); removeBtn.textContent = '✕';
      removeBtn.addEventListener('click', () => { editorBlocks.splice(i, 1); renderEditorBlocks(); });
      controls.append(upBtn, downBtn, removeBtn);

      row.append(field, controls);
      container.appendChild(row);
    });
  }

  function addBlock(type, mediaType) {
    if (type === 'text') editorBlocks.push({ type: 'text', text: '' });
    else editorBlocks.push({ type: 'media', mediaType, file: null, existingMediaId: null });
    renderEditorBlocks();
  }

  function openEditor(note) {
    editingNoteId = note ? note.id : null;
    $('note-editor-title').textContent = note ? 'Edit Note' : 'New Note';
    $('note-title-input').value = note ? note.title : '';
    $('note-author-input').value = note ? (note.author_name || '') : '';
    $('note-category-select').value = note ? note.category : 'Note';
    $('note-unlock-date').value = note ? (note.unlock_date || '') : '';
    $('note-editor-error').textContent = '';

    editorBlocks = note
      ? (note.body || []).map((b) => b.type === 'text'
          ? { type: 'text', text: b.text }
          : { type: 'media', mediaType: (mediaMap[b.media_id] || {}).type || 'photo', file: null, existingMediaId: b.media_id })
      : [{ type: 'text', text: '' }];
    renderEditorBlocks();
    $('note-editor-modal').classList.remove('hidden');
  }
  function closeEditor() {
    $('note-editor-modal').classList.add('hidden');
  }

  async function save() {
    if (!currentChild) return;
    const familyId = FamilyAuth.getFamilyId();
    const title = $('note-title-input').value.trim();
    const author_name = $('note-author-input').value.trim();
    const category = $('note-category-select').value;
    const unlock_date = $('note-unlock-date').value || null;

    const body = [];
    for (const block of editorBlocks) {
      if (block.type === 'text') {
        if (block.text && block.text.trim()) body.push({ type: 'text', text: block.text });
        continue;
      }
      let mediaId = block.existingMediaId;
      if (block.file) {
        try {
          const uploaded = await Storage.upload('media', familyId, block.file);
          const { data: mediaRow, error: mediaErr } = await supabaseClient
            .from('media').insert({
              family_id: familyId, child_id: currentChild.id, type: block.mediaType, storage_path: uploaded.path,
            }).select('*').single();
          if (mediaErr) throw mediaErr;
          mediaMap[mediaRow.id] = mediaRow;
          mediaId = mediaRow.id;
        } catch (err) {
          $('note-editor-error').textContent = `Upload failed: ${err.message}`;
          return;
        }
      }
      if (mediaId) body.push({ type: 'media', media_id: mediaId });
    }

    const row = { family_id: familyId, child_id: currentChild.id, title, author_name, category, unlock_date, body };
    const query = editingNoteId
      ? supabaseClient.from('notes').update(row).eq('id', editingNoteId)
      : supabaseClient.from('notes').insert(row);
    const { error } = await query;
    if (error) { $('note-editor-error').textContent = error.message; return; }

    closeEditor();
    await loadAndRender(currentChild);
  }

  function setSortMode(mode) {
    sortMode = mode;
    document.querySelectorAll('#sort-toggle button').forEach((b) => b.classList.toggle('active', b.dataset.sort === mode));
    render();
  }

  function init() {
    $('new-note-btn').addEventListener('click', () => openEditor(null));
    $('note-editor-cancel-btn').addEventListener('click', closeEditor);
    $('note-editor-save-btn').addEventListener('click', save);
    $('add-text-block-btn').addEventListener('click', () => addBlock('text'));
    $('add-photo-block-btn').addEventListener('click', () => addBlock('media', 'photo'));
    $('add-video-block-btn').addEventListener('click', () => addBlock('media', 'video'));
    $('add-gif-block-btn').addEventListener('click', () => addBlock('media', 'gif'));
    document.querySelectorAll('#sort-toggle button').forEach((b) => b.addEventListener('click', () => setSortMode(b.dataset.sort)));
  }

  return { init, loadAndRender };
})();

Notes.init();
