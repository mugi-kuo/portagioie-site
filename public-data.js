import { getSupabase } from './supabase-client.js';

const supabase = getSupabase();
if (!supabase) throw new Error('Supabaseの接続設定がありません。');

export async function loadPublicData() {
  const [members, gallery, events, diary, notices, settingsResult] = await Promise.all([
    read('members', 'character_name,main_job,bio,note,published_image_path,sort_order', (query) => query.eq('is_published', true).order('sort_order').order('character_name')),
    read('gallery_images', 'caption,published_image_path,created_at', (query) => query.eq('is_published', true).order('created_at', { ascending: false })),
    read('events', 'title,starts_at,status,summary,details,published_image_path', (query) => query.eq('is_published', true).order('starts_at', { ascending: true, nullsFirst: false })),
    read('diary_posts', 'title,body,published_image_path,created_at', (query) => query.eq('is_published', true).order('created_at', { ascending: false })),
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
function makeCard({ image, alt, title, meta, texts = [] }) {
  const article = document.createElement('article'); article.className = 'dynamic-card';
  if (image) {
    const img = document.createElement('img'); img.className = 'dynamic-card-image'; img.src = image; img.alt = alt || ''; img.loading = 'lazy';
    article.append(img);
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
    meta: row.main_job, texts: [row.bio, row.note]
  }));
}
function renderGallery(rows) {
  setCollection('gallery-list', 'gallery-empty', rows, (row) => {
    const figure = makeCard({ image: imageUrl(row.published_image_path), alt: row.caption || 'FCメンバーのスクリーンショット', title: row.caption || 'Portagioieの思い出' });
    return figure;
  });
}
function renderEvents(rows) {
  setCollection('event-list', 'event-empty', rows, (row) => {
    const article = makeCard({ image: imageUrl(row.published_image_path), alt: row.title, title: row.title,
      meta: [formatDate(row.starts_at), row.status].filter(Boolean).join(' · '), texts: [row.summary, row.details] });
    const badge = document.createElement('span'); badge.className = 'event-status'; badge.textContent = row.status || '予定';
    article.querySelector('.dynamic-card-content').prepend(badge);
    return article;
  });
}
function renderDiary(rows) {
  setCollection('diary-list', 'diary-empty', rows, (row) => makeCard({
    image: imageUrl(row.published_image_path), alt: row.title, title: row.title,
    meta: formatDate(row.created_at), texts: [row.body]
  }));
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
