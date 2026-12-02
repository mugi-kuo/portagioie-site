import { getSupabase } from './supabase-client.js';

const supabase = getSupabase();
const params = new URLSearchParams(location.search);
const type = params.get('type');
const id = params.get('id');
const message = document.getElementById('detail-message');
const article = document.getElementById('detail-article');

const contentTypes = {
  member: {
    table: 'members',
    columns: 'id,character_name,main_job,bio,note,published_image_path,sort_order',
    listUrl: 'index.html#members',
    label: 'MEMBER PROFILE',
    title: (row) => row.character_name || 'メンバー紹介',
    meta: (row) => row.main_job || '',
    order: (query) => query.order('sort_order').order('character_name')
  },
  diary: {
    table: 'diary_posts',
    columns: 'id,title,body,published_image_path,created_at',
    listUrl: 'index.html#diary',
    label: 'FC DIARY',
    title: (row) => row.title || '日記',
    meta: (row) => formatDate(row.created_at),
    order: (query) => query.order('created_at', { ascending: false })
  },
  event: {
    table: 'events',
    columns: 'id,title,starts_at,status,summary,details,published_image_path',
    listUrl: 'index.html#event',
    label: 'FC EVENT',
    title: (row) => row.title || 'イベント',
    meta: (row) => [formatDate(row.starts_at), row.status].filter(Boolean).join(' · '),
    order: (query) => query.order('starts_at', { ascending: true, nullsFirst: false })
  }
};

start().catch((error) => showMessage(`ページを読み込めませんでした: ${error.message}`));

async function start() {
  const definition = contentTypes[type];
  if (definition) {
    document.getElementById('detail-back-link').href = definition.listUrl;
  }
  if (!supabase) return showMessage('サイトの接続設定を確認できませんでした。');
  if (!definition || !isUuid(id)) return showMessage('このページの情報が見つかりませんでした。');

  const { data: row, error } = await supabase.from(definition.table)
    .select(definition.columns).eq('id', id).eq('is_published', true).maybeSingle();
  if (error || !row) return showMessage('記事が見つからないか、現在公開されていません。');

  document.getElementById('detail-eyebrow').textContent = definition.label;
  document.getElementById('detail-title').textContent = definition.title(row);
  const meta = document.getElementById('detail-meta');
  meta.textContent = definition.meta(row);
  meta.hidden = !meta.textContent;
  renderImage(row, definition);
  renderContent(row, type);
  if (type === 'diary') await renderDiaryNavigation(definition, row);
  document.title = `${definition.title(row)} | Portagioie`;
  message.hidden = true;
  article.hidden = false;
}

function renderImage(row, definition) {
  const figure = document.getElementById('detail-figure');
  const path = row.published_image_path;
  if (!path && type !== 'member') return;
  figure.hidden = false;
  if (path) {
    const image = document.getElementById('detail-image');
    image.src = supabase.storage.from('published-assets').getPublicUrl(path).data.publicUrl;
    image.alt = `${definition.title(row)}の画像`;
    image.onerror = () => { figure.hidden = true; };
  } else {
    figure.replaceChildren();
    const placeholder = document.createElement('p');
    placeholder.className = 'detail-image-placeholder';
    placeholder.textContent = 'キャラクター画像は未登録です';
    figure.append(placeholder);
  }
}

function renderContent(row, contentType) {
  const content = document.getElementById('detail-content');
  content.replaceChildren();
  if (contentType === 'member') {
    addSection(content, '自己紹介', row.bio);
    addSection(content, 'ひとこと', row.note);
    if (!row.main_job && !row.bio && !row.note) addQuietMessage(content, 'プロフィール情報は準備中です。');
  } else if (contentType === 'diary') {
    addSection(content, '', row.body || '本文はありません。');
  } else {
    addSection(content, 'イベント内容', row.summary);
    addSection(content, '詳細', row.details);
    if (!row.summary && !row.details) addQuietMessage(content, 'イベントの詳細は現在準備中です。');
  }
}

function addSection(container, title, text) {
  if (!text) return;
  const section = document.createElement('section');
  section.className = 'detail-copy-section';
  if (title) {
    const heading = document.createElement('h2');
    heading.textContent = title;
    section.append(heading);
  }
  const paragraph = document.createElement('p');
  paragraph.className = 'detail-copy';
  paragraph.textContent = text;
  section.append(paragraph);
  container.append(section);
}

function addQuietMessage(container, text) {
  const paragraph = document.createElement('p');
  paragraph.className = 'detail-quiet-message';
  paragraph.textContent = text;
  container.append(paragraph);
}

async function renderDiaryNavigation(definition, current) {
  const navigation = document.getElementById('detail-pagination');
  const { data, error } = await definition.order(
    supabase.from(definition.table).select('id,title,created_at').eq('is_published', true)
  );
  if (error || !data?.length) return;
  const index = data.findIndex((row) => row.id === current.id);
  if (index < 0) return;
  const previous = document.getElementById('detail-previous');
  const next = document.getElementById('detail-next');
  if (index > 0) setNeighbor(previous, data[index - 1], '前の記事');
  if (index < data.length - 1) setNeighbor(next, data[index + 1], '次の記事');
  navigation.hidden = previous.hidden && next.hidden;
}

function setNeighbor(link, row, label) {
  link.href = `detail.html?type=diary&id=${encodeURIComponent(row.id)}`;
  link.querySelector('span').textContent = label;
  link.querySelector('strong').textContent = row.title || 'タイトルなし';
  link.hidden = false;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ja-JP', { dateStyle: 'long', timeStyle: 'short' });
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function showMessage(text) {
  message.textContent = text;
}
