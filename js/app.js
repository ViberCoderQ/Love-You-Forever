// Wires the auth state, child switcher, and view nav together. Each feature module (Notes,
// Gallery, Slideshow) only knows how to render for "the current child" -- this file decides when
// that's changed and tells them to reload.
(function () {
  const $ = (id) => document.getElementById(id);
  let activeView = 'timeline';

  function showView(view) {
    activeView = view;
    ['timeline', 'gallery', 'slideshow'].forEach((v) => $(`view-${v}`).classList.toggle('hidden', v !== view));
    document.querySelectorAll('#view-nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    refreshActiveView();
  }

  function refreshActiveView() {
    const child = Children.getCurrent();
    if (activeView === 'timeline') Notes.loadAndRender(child);
    else if (activeView === 'gallery') Gallery.load(child);
    else if (activeView === 'slideshow') Slideshow.load(child);
  }

  document.querySelectorAll('#view-nav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

  Children.onChange(() => refreshActiveView());

  FamilyAuth.onChange((familyId) => {
    $('app-main').classList.toggle('hidden', !familyId);
    if (familyId) Children.load(familyId);
  });
})();
