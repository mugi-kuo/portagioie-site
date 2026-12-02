(() => {
  const pages = [...document.querySelectorAll('[data-page]')];
  const links = [...document.querySelectorAll('[data-page-link]')];
  const header = document.getElementById('site-header');
  const menuButton = document.querySelector('.menu-toggle');
  const nav = document.getElementById('site-nav');
  const knownPages = new Set(pages.map((page) => page.dataset.page));

  function closeMenu() {
    header.classList.remove('menu-open');
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'メニューを開く');
  }

  function showPage(name) {
    const next = knownPages.has(name) ? name : 'top';
    for (const page of pages) {
      const active = page.dataset.page === next;
      page.hidden = !active;
      page.classList.toggle('is-active', active);
    }
    for (const link of links) {
      if (link.dataset.pageLink === next && link.closest('nav')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const heading = document.querySelector(`[data-page="${next}"] h1`);
    document.title = next === 'top' ? 'Portagioie | 自分らしく、気ままに過ごせる場所' : `${heading?.textContent.trim() || 'Portagioie'} | Portagioie`;
    closeMenu();
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function navigate(name) {
    if (!knownPages.has(name)) return;
    if (location.hash === `#${name}`) showPage(name);
    else location.hash = name;
  }

  for (const link of links) {
    link.addEventListener('click', (event) => {
      const name = link.dataset.pageLink;
      if (!knownPages.has(name)) return;
      event.preventDefault();
      navigate(name);
    });
  }

  window.addEventListener('hashchange', () => showPage(location.hash.slice(1) || 'top'));
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    header.classList.toggle('menu-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニューを開く');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });

  let compact = false;
  window.addEventListener('scroll', () => {
    const next = window.scrollY > 30;
    if (next !== compact) {
      compact = next;
      header.classList.toggle('is-compact', compact);
    }
  }, { passive: true });

  showPage(location.hash.slice(1) || 'top');
  if (window.PORTAGIOIE_CONFIG?.supabaseUrl && window.PORTAGIOIE_CONFIG?.supabaseAnonKey) {
    import('./public-data.js').then(({ loadPublicData }) => loadPublicData()).catch((error) => console.error('公開データを読み込めませんでした。', error));
  }
})();

