import { getSupabase } from './supabase-client.js';

const supabase = getSupabase();
if (!supabase) throw new Error('Supabaseの接続設定がありません。');
let galleryItems = [];

export async function loadPublicData() {
  setupGalleryLightbox();
  const [members, gallery, events, diary, notices, settingsResult] = await Promise.all([
    read('members', 'id,character_name,main_job,bio,note,published_image_path,sort_order', (query) => query.eq('is_published', true).order('sort_order').order('character_name')),
    read('gallery_images', 'id,caption,published_image_path,created_at', (query) => query.eq('is_published', true).order('created_at', { ascending: false })),
    read('events', 'id,title,starts_at,status,summary,details,published_image_path', (query) => query.eq('is_published', true).order('starts_at', { ascending: true, nullsFirst: false })),
    read('diary_posts', 'id,title,body,published_image_path,created_at', (query) => query.eq('is_published', true).order('created_at', { ascending: false })),
    read('announcements', 'title,body,created_at', (query) => query.eq('is_active', true).order('created_at', { ascending: false })),
    read('site_settings', 'recruiting,hero_image_path', (query) => query.eq('id', 'main').maybeSingle(), true)
  ]);
  const settings = settingsResult || await read('site_settings', 'recruiting', (query) => query.eq('id', 'main').maybeSingle(), true);
  renderMembers(members);
  renderGallery(gallery);
  renderEvents(events);
  renderDiary(diary);
  renderNotices(notices);
  renderRecruitment(settings?.recruiting ?? true);
  renderHeroImage(settings?.hero_image_path || '');
}

async function read(table, columns, buildQuery, single = false) {
  try {
    let query = supabase.from(table).select(columns);
    query = buildQuery(query);
    const { data, error } = await query;
    if (error) throw error;
    return single ? data : (data || []);
  } catch (error) {
    console.error(`${table} の読み込みに失敗しました。`, error);
    return single ? null : [];
  }
}

function imageUrl(path) {
  if (!path) return '';
  return supabase.storage.from('published-assets').getPublicUrl(path).data.publicUrl;
}
function setCollection(listId, emptyId, rows, render) {
  const list = document.getElementById(listId);
  const empty = document.getElementById(emptyId);
  if (!list || !empty) return;
  list.replaceChildren();
  empty.hidden = rows.length > 0;
  list.hidden = rows.length === 0;
  for (const row of rows) list.append(render(row));
}
function makeCard({ image, alt, title, meta, texts = [], href = '', onImageClick = null }) {
  const article = document.createElement(href ? 'a' : 'article');
  article.className = `dynamic-card${href ? ' dynamic-card-link' : ''}`;
  if (href) article.href = href;
  if (image) {
    const img = document.createElement('img'); img.className = 'dynamic-card-image'; img.src = image; img.alt = alt || ''; img.loading = 'lazy';
    if (onImageClick) {
      const button = document.createElement('button');
      button.className = 'gallery-image-button'; button.type = 'button';
      button.setAttribute('aria-label', `${title || alt || '写真'}を拡大表示`);
      button.addEventListener('click', onImageClick);
      button.append(img); article.append(button);
    } else article.append(img);
  }
  const content = document.createElement('div'); content.className = 'dynamic-card-content';
  const heading = document.createElement('h2'); heading.textContent = title || ''; content.append(heading);
  if (meta) { const metaNode = document.createElement('p'); metaNode.className = 'dynamic-meta'; metaNode.textContent = meta; content.append(metaNode); }
  for (const text of texts.filter(Boolean)) { const paragraph = document.createElement('p'); paragraph.textContent = text; content.append(paragraph); }
  article.append(content);
  return article;
}
function renderMembers(rows) {
  setCollection('members-list', 'members-empty', rows, (row) => makeCard({
    image: imageUrl(row.published_image_path), alt: `${row.character_name}のキャラクター画像`, title: row.character_name,
    meta: row.main_job, texts: [row.bio, row.note], href: detailUrl('member', row.id)
  }));
}
function renderGallery(rows) {
  galleryItems = rows.filter((row) => row.published_image_path).map((row) => ({
    id: row.id, path: row.published_image_path, caption: row.caption || 'Portagioieの思い出'
  }));
  setCollection('gallery-list', 'gallery-empty', rows, (row) => {
    const galleryIndex = galleryItems.findIndex((item) => item.id === row.id);
    return makeCard({
      image: imageUrl(row.published_image_path), alt: row.caption || 'FCメンバーのスクリーンショット', title: row.caption || 'Portagioieの思い出',
      onImageClick: row.published_image_path ? () => openGalleryImage(galleryIndex) : null
    });
  });
}
function renderEvents(rows) {
  const empty = document.getElementById('event-empty');
  const groups = document.getElementById('event-groups');
  if (!empty || !groups) return;
  empty.hidden = rows.length > 0;
  groups.hidden = rows.length === 0;
  const now = Date.now();
  const upcoming = rows.filter((row) => !row.starts_at || new Date(row.starts_at).getTime() >= now);
  const past = rows.filter((row) => row.starts_at && new Date(row.starts_at).getTime() < now);
  const renderEvent = (row) => {
    const article = makeCard({ image: imageUrl(row.published_image_path), alt: row.title, title: row.title,
      meta: [formatDate(row.starts_at), row.status].filter(Boolean).join(' · '), texts: [row.summary], href: detailUrl('event', row.id) });
    const badge = document.createElement('span'); badge.className = 'event-status'; badge.textContent = row.status || '予定';
    article.querySelector('.dynamic-card-content').prepend(badge);
    return article;
  };
  setCollection('upcoming-event-list', 'upcoming-events-empty', upcoming, renderEvent);
  setCollection('past-event-list', 'past-events-empty', past, renderEvent);
}
function renderDiary(rows) {
  setCollection('diary-list', 'diary-empty', rows, (row) => makeCard({
    image: imageUrl(row.published_image_path), alt: row.title, title: row.title,
    meta: formatDate(row.created_at), texts: [row.body], href: detailUrl('diary', row.id)
  }));
}
function detailUrl(type, id) {
  return `detail.html?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
}

function setupGalleryLightbox() {
  const dialog = document.getElementById('gallery-lightbox');
  if (!dialog || dialog.dataset.bound) return;
  dialog.dataset.bound = 'true';
  dialog.querySelector('.lightbox-close').addEventListener('click', () => dialog.close());
  dialog.querySelector('.lightbox-previous').addEventListener('click', () => moveGallery(-1));
  dialog.querySelector('.lightbox-next').addEventListener('click', () => moveGallery(1));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveGallery(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveGallery(1); }
  });
  let touchStartX = null;
  const image = document.getElementById('lightbox-image');
  image.addEventListener('pointerdown', (event) => { touchStartX = event.clientX; }, { passive: true });
  image.addEventListener('pointerup', (event) => {
    if (touchStartX === null) return;
    const distance = event.clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(distance) > 48) moveGallery(distance > 0 ? -1 : 1);
  }, { passive: true });
  image.addEventListener('pointercancel', () => { touchStartX = null; });
}

function openGalleryImage(index) {
  if (!galleryItems.length || index < 0) return;
  galleryIndex = index;
  renderGalleryImage();
  const dialog = document.getElementById('gallery-lightbox');
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.lightbox-close').focus();
}

let galleryIndex = 0;
function moveGallery(direction) {
  if (galleryItems.length < 2) return;
  galleryIndex = (galleryIndex + direction + galleryItems.length) % galleryItems.length;
  renderGalleryImage();
}

function renderGalleryImage() {
  const item = galleryItems[galleryIndex];
  if (!item) return;
  const image = document.getElementById('lightbox-image');
  image.src = imageUrl(item.path);
  image.alt = item.caption;
  document.getElementById('lightbox-caption').textContent = `${item.caption}（${galleryIndex + 1} / ${galleryItems.length}）`;
  document.querySelector('.lightbox-previous').disabled = galleryItems.length < 2;
  document.querySelector('.lightbox-next').disabled = galleryItems.length < 2;
}
function renderNotices(rows) {
  const section = document.getElementById('home-notices');
  if (!section) return;
  section.replaceChildren();
  section.hidden = rows.length === 0;
  for (const row of rows) {
    const item = document.createElement('article'); item.className = 'home-notice-item';
    const title = document.createElement('strong'); title.textContent = row.title;
    const body = document.createElement('p'); body.textContent = row.body;
    item.append(title, body); section.append(item);
  }
}
function renderRecruitment(isOpen) {
  const status = isOpen ? 'メンバー募集中' : '現在、募集を休止しています';
  const page = document.getElementById('join-status-line');
  const banner = document.getElementById('join-title');
  const home = document.getElementById('home-recruiting-status');
  if (page) page.textContent = `Manaデータセンター／Asuraワールド · ${status}`;
  if (banner) banner.textContent = status;
  if (home) home.textContent = isOpen ? '新しい仲間を募集中です。' : '自分のペースで、エオルゼアの毎日を。';
}
function renderHeroImage(path) {
  const hero = document.querySelector('.hero-image');
  const image = document.getElementById('home-hero-image');
  const placeholder = document.getElementById('hero-placeholder-content');
  if (!hero || !image || !placeholder) return;
  if (!path) {
    image.hidden = true;
    image.removeAttribute('src');
    placeholder.hidden = false;
    hero.classList.remove('has-photo');
    return;
  }
  image.onerror = () => {
    image.hidden = true;
    image.removeAttribute('src');
    placeholder.hidden = false;
    hero.classList.remove('has-photo');
  };
  image.src = imageUrl(path);
  image.hidden = false;
  placeholder.hidden = true;
  hero.classList.add('has-photo');
}
function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });
}
