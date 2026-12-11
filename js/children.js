// Child profiles: who this family is keeping a memento journal for. Everything else (notes,
// gallery, slideshow) is scoped to whichever child is currently selected in the switcher.
const Children = (() => {
  const $ = (id) => document.getElementById(id);

  let list = [];
  let currentId = null;
  const changeListeners = []; // called with the current child object (or null) when it changes

  function getCurrent() {
    return list.find((c) => c.id === currentId) || null;
  }
  function getAll() {
    return list;
  }
  function onChange(cb) {
    changeListeners.push(cb);
  }
  function notifyChange() {
    const current = getCurrent();
    changeListeners.forEach((cb) => { try { cb(current); } catch (err) { console.error('[Children] onChange listener failed:', err); } });
  }

  function renderSwitcher() {
    const sel = $('child-switcher');
    sel.innerHTML = '';
    if (list.length === 0) {
      sel.innerHTML = '<option value="">No children yet</option>';
      return;
    }
    list.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
    if (!currentId || !list.some((c) => c.id === currentId)) currentId = list[0].id;
    sel.value = currentId;
  }

  async function load(familyId) {
    const { data, error } = await supabaseClient
      .from('children').select('*').eq('family_id', familyId).order('birthdate', { ascending: true });
    if (error) { console.error('[Children] load failed:', error); return; }
    list = data || [];
    renderSwitcher();
    notifyChange();
  }

  function openEditor(child) {
    $('child-editor-title').textContent = child ? `Edit ${child.name}` : 'Add a Child';
    $('child-id').value = child ? child.id : '';
    $('child-name').value = child ? child.name : '';
    $('child-birthdate').value = child ? (child.birthdate || '') : '';
    $('child-editor-error').textContent = '';
    $('child-editor-modal').classList.remove('hidden');
  }
  function closeEditor() {
    $('child-editor-modal').classList.add('hidden');
  }

  async function save() {
    const familyId = FamilyAuth.getFamilyId();
    const id = $('child-id').value;
    const name = $('child-name').value.trim();
    const birthdate = $('child-birthdate').value || null;
    if (!name) { $('child-editor-error').textContent = 'Give this child a name.'; return; }

    let avatarPath;
    const file = $('child-avatar-file').files[0];
    if (file) {
      try {
        const uploaded = await Storage.upload('media', familyId, file);
        avatarPath = uploaded.path;
      } catch (err) {
        $('child-editor-error').textContent = `Photo upload failed: ${err.message}`;
        return;
      }
    }

    const row = { family_id: familyId, name, birthdate };
    if (avatarPath) row.avatar_path = avatarPath;

    const query = id
      ? supabaseClient.from('children').update(row).eq('id', id)
      : supabaseClient.from('children').insert(row);
    const { error } = await query;
    if (error) { $('child-editor-error').textContent = error.message; return; }

    closeEditor();
    await load(familyId);
  }

  function switchTo(id) {
    currentId = id;
    notifyChange();
  }

  function init() {
    $('add-child-btn').addEventListener('click', () => openEditor(null));
    $('child-editor-cancel-btn').addEventListener('click', closeEditor);
    $('child-editor-save-btn').addEventListener('click', save);
    $('edit-child-btn').addEventListener('click', () => openEditor(getCurrent()));
    $('child-switcher').addEventListener('change', (e) => switchTo(e.target.value));
  }

  return { init, load, getCurrent, getAll, onChange, switchTo };
})();

Children.init();
