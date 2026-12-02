const setupState = document.getElementById('setup-state');
const authState = document.getElementById('auth-state');
const dashboard = document.getElementById('dashboard');
const authMessage = document.getElementById('auth-message');
const dashboardMessage = document.getElementById('dashboard-message');
const entryForm = document.getElementById('entry-form');
const entryList = document.getElementById('entry-list');
const entityTitle = document.getElementById('entity-title');
const previewDialog = document.getElementById('preview-dialog');
const previewContent = document.getElementById('preview-content');
const config = window.PORTAGIOIE_CONFIG || {};
let supabase;
let previewObjectUrl = '';
let currentHeroImagePath = '';
let settingsLoaded = false;
let heroColumnAvailable = false;

const definitions = {
  members: {
    title: 'メンバー', table: 'members', titleField: 'character_name', metaField: 'main_job', publicationField: 'is_published', hasImage: true,
    fields: [
      { name: 'character_name', label: 'キャラクター名', type: 'text', required: true },
      { name: 'main_job', label: 'メインジョブ', type: 'text' },
      { name: 'bio', label: '自己紹介', type: 'textarea', full: true },
      { name: 'note', label: '自由記入欄', type: 'textarea', full: true },
      { name: 'upload', label: 'キャラクター画像', type: 'file', full: true, accept: 'image/png,image/jpeg,image/webp' }
    ]
  },
  gallery_images: {
    title: 'ギャラリー', table: 'gallery_images', titleField: 'caption', metaField: 'created_at', publicationField: 'is_published', hasImage: true,
    fields: [
      { name: 'caption', label: 'キャプション', type: 'text' },
      { name: 'upload', label: 'スクリーンショット', type: 'file', required: true, full: true, accept: 'image/png,image/jpeg,image/webp' }
    ]
  },
  events: {
    title: 'イベント', table: 'events', titleField: 'title', metaField: 'starts_at', publicationField: 'is_published', hasImage: true,
    fields: [
      { name: 'title', label: 'イベント名', type: 'text', required: true },
      { name: 'starts_at', label: '開催日時', type: 'datetime-local' },
      { name: 'summary', label: '内容', type: 'textarea', full: true },
      { name: 'details', label: '詳細説明', type: 'textarea', full: true },
      { name: 'status', label: '募集状況', type: 'select', options: ['募集中','締切','終了'] },
      { name: 'upload', label: '画像（任意）', type: 'file', full: true, accept: 'image/png,image/jpeg,image/webp' }
    ]
  },
  diary_posts: {
    title: '日記', table: 'diary_posts', titleField: 'title', metaField: 'created_at', publicationField: 'is_published', hasImage: true,
    fields: [
      { name: 'title', label: 'タイトル', type: 'text', required: true },
      { name: 'body', label: '本文', type: 'textarea', required: true, full: true },
      { name: 'upload', label: '画像（任意）', type: 'file', full: true, accept: 'image/png,image/jpeg,image/webp' }
    ]
  },
  announcements: {
    title: 'お知らせ', table: 'announcements', titleField: 'title', metaField: 'created_at', publicationField: 'is_active', hasImage: false,
    fields: [
      { name: 'title', label: 'タイトル', type: 'text', required: true },
      { name: 'body', label: '本文', type: 'textarea', required: true, full: true }
    ]
  }
};

if (!config.supabaseUrl || !config.supabaseAnonKey) {
  setupState.hidden = false;
} else {
  setupState.hidden = true;
  startAdmin().catch((error) => {
    authState.hidden = false;
    setMessage(authMessage, `接続できませんでした: ${error.message}`, true);
  });
}

async function startAdmin() {
  const { getSupabase } = await import('./supabase-client.js');
  supabase = getSupabase();
  if (!supabase) throw new Error('SupabaseのURLまたは公開用キーを確認してください。');
  authState.hidden = false;

  document.getElementById('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage(authMessage, 'ログインしています…');
    const { data, error } = await supabase.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') });
    if (error) return setMessage(authMessage, 'ログインできませんでした。入力内容を確認してください。', true);
    await checkAdmin(data.user);
  });

  document.getElementById('reset-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    const redirectTo = `${location.origin}${location.pathname.replace(/admin\.html?$/i, 'admin.html')}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    setMessage(authMessage, error ? 'リセットメールを送れませんでした。設定を確認してください。' : '登録メールアドレスに案内を送りました。', Boolean(error));
  });

  const loginForm = document.getElementById('login-form');
  const resetForm = document.getElementById('reset-form');
  const passwordUpdateForm = document.getElementById('password-update-form');
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      authState.hidden = false; dashboard.hidden = true;
      loginForm.hidden = true; resetForm.hidden = true; passwordUpdateForm.hidden = false;
      setMessage(authMessage, '新しいパスワードを設定してください。');
    }
  });
  passwordUpdateForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(passwordUpdateForm);
    const password = String(values.get('password') || '');
    if (password !== values.get('confirm')) return setMessage(authMessage, '確認用のパスワードが一致しません。', true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return setMessage(authMessage, 'パスワードを更新できませんでした。', true);
    await supabase.auth.signOut();
    passwordUpdateForm.reset(); passwordUpdateForm.hidden = true;
    loginForm.hidden = false; resetForm.hidden = false;
    setMessage(authMessage, 'パスワードを更新しました。新しいパスワードでログインしてください。');
  });
  document.getElementById('logout-button').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) setMessage(dashboardMessage, 'ログアウトできませんでした。', true);
    else showLogin();
  });

  document.querySelectorAll('[data-entity]').forEach((button) => button.addEventListener('click', () => selectEntity(button.dataset.entity)));
  document.getElementById('new-entry').addEventListener('click', () => resetEntryForm());
  document.getElementById('cancel-edit').addEventListener('click', () => resetEntryForm());
  document.getElementById('settings-form').addEventListener('submit', saveSettings);
  entryForm.addEventListener('submit', saveEntry);
  document.getElementById('preview-entry').addEventListener('click', previewForm);
  document.getElementById('close-preview').addEventListener('click', closePreview);
  previewDialog.addEventListener('click', (event) => { if (event.target === previewDialog) closePreview(); });
  document.getElementById('retry-cleanup').addEventListener('click', retryCleanupQueue);

  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) await checkAdmin(session.user);

  async function checkAdmin(user) {
    setMessage(authMessage, '管理者権限を確認しています…');
    const { data, error } = await supabase.from('site_admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (error || !data) {
      await supabase.auth.signOut();
      return setMessage(authMessage, error ? '管理者情報を確認できません。データベース設定を確認してください。' : 'このアカウントには管理者権限がありません。', true);
    }
    authState.hidden = true; dashboard.hidden = false;
    setMessage(dashboardMessage, '管理者としてログイン中です。');
    try {
      await selectEntity('members');
      await loadSettings();
      await loadCleanupQueue();
    } catch (initializationError) {
      setMessage(dashboardMessage, `管理画面を初期化できませんでした: ${initializationError.message}`, true);
    }
  }

  function showLogin() {
    dashboard.hidden = true; authState.hidden = false;
    setMessage(authMessage, 'ログアウトしました。');
  }

  async function selectEntity(name) {
    if (!definitions[name]) return;
    dashboard.dataset.entity = name;
    entityTitle.textContent = definitions[name].title;
    document.querySelectorAll('[data-entity]').forEach((button) => button.setAttribute('aria-current', String(button.dataset.entity === name)));
    resetEntryForm(); await loadEntries();
  }

  function resetEntryForm(row = null) {
    entryForm.replaceChildren();
    const definition = definitions[dashboard.dataset.entity || 'members'];
    const effective = row ? effectiveRow(row) : null;
    entryForm.dataset.editId = row?.id || '';
    entryForm.dataset.isPublished = String(row ? isPublished(definition, row) : false);
    entryForm.dataset.sourceImagePath = effective?.image_path || '';
    entryForm.dataset.publishedImagePath = row?.published_image_path || '';
    entryForm.dataset.existingDraftImagePath = row?.draft_data?.image_path || '';
    for (const field of definition.fields) {
      const label = document.createElement('label'); label.className = `field${field.full ? ' full' : ''}`;
      label.append(document.createTextNode(field.label));
      let input;
      if (field.type === 'textarea') input = document.createElement('textarea');
      else if (field.type === 'select') {
        input = document.createElement('select');
        for (const value of field.options) { const option = document.createElement('option'); option.value = value; option.textContent = value; input.append(option); }
      } else input = document.createElement('input');
      input.name = field.name;
      if (input instanceof HTMLInputElement) input.type = field.type;
      if (field.accept) input.accept = field.accept;
      if (field.type !== 'file' && field.required) input.required = true;
      if (field.type === 'file') input.addEventListener('change', () => validateImageInput(input));
      if (effective && field.type !== 'file') {
        if (field.type === 'datetime-local' && effective[field.name]) input.value = toLocalDateTime(effective[field.name]);
        else input.value = effective[field.name] ?? '';
      }
      if (field.type === 'file') {
        input.required = Boolean(field.required && !effective?.image_path);
        const hint = document.createElement('small'); hint.textContent = effective?.image_path ? '画像を選ぶと差し替えます。PNG・JPEG・WebP／8MBまで' : 'PNG・JPEG・WebP／8MBまで';
        label.append(input, hint);
      } else label.append(input);
      entryForm.append(label);
    }
    const save = document.createElement('button'); save.className = 'primary-button'; save.type = 'submit'; save.textContent = row && isPublished(definition, row) ? '変更案を保存' : '下書きを保存';
    entryForm.append(save);
    document.getElementById('cancel-edit').hidden = !row;
    document.getElementById('new-entry').hidden = Boolean(row);
  }

  async function loadEntries() {
    const definition = definitions[dashboard.dataset.entity || 'members'];
    setMessage(dashboardMessage, '読み込み中…');
    const { data, error } = await supabase.from(definition.table).select('*').order('created_at', { ascending: false });
    if (error) { entryList.textContent = `読み込みエラー: ${error.message}`; return setMessage(dashboardMessage, 'データを読み込めませんでした。', true); }
    const { data: revisions, error: revisionError } = await supabase.from('content_drafts').select('content_id,payload').eq('content_table', definition.table);
    if (revisionError) { entryList.textContent = `変更案の読み込みエラー: ${revisionError.message}`; return setMessage(dashboardMessage, '変更案を読み込めませんでした。', true); }
    const revisionMap = new Map((revisions || []).map((revision) => [revision.content_id, revision.payload]));
    renderEntries(definition, (data || []).map((row) => ({ ...row, draft_data: revisionMap.get(row.id) || null })));
    setMessage(dashboardMessage, `${definition.title}を読み込みました。`);
  }

  function renderEntries(definition, rows) {
    entryList.replaceChildren();
    if (!rows.length) { const empty = document.createElement('p'); empty.className = 'empty-list'; empty.textContent = 'まだ登録されていません。'; entryList.append(empty); return; }
    for (const row of rows) {
      const published = isPublished(definition, row);
      const hasRevision = Boolean(row.draft_data);
      const item = document.createElement('article'); item.className = 'entry-row';
      const copy = document.createElement('div'); copy.className = 'entry-copy';
      const title = document.createElement('strong'); title.textContent = effectiveRow(row)[definition.titleField] || '(タイトルなし)';
      const meta = document.createElement('span'); meta.textContent = formatMeta(effectiveRow(row)[definition.metaField]);
      const badge = document.createElement('span'); badge.className = `publication-badge ${published ? 'is-published' : 'is-draft'}`;
      badge.textContent = published ? (hasRevision ? '公開済み・変更案あり' : '公開済み') : '下書き';
      copy.append(title, meta, badge);
      if (published && row.published_image_path && hasRevision) {
        const note = document.createElement('span'); note.className = 'cleanup-note'; note.textContent = '公開中の内容は変更案を公開するまで維持されます。'; copy.append(note);
      }
      const actions = document.createElement('div'); actions.className = 'entry-actions';
      actions.append(makeAction('プレビュー', () => previewRow(definition, row)));
      actions.append(makeAction('編集', () => resetEntryForm(row)));
      if (!published || hasRevision) actions.append(makeAction(published ? '変更案を公開' : '公開する', () => publishEntry(definition, row), 'publish-button'));
      if (published) actions.append(makeAction('下書きに戻す', () => unpublishEntry(definition, row), 'draft-button'));
      actions.append(makeAction('削除', () => deleteEntry(definition, row), 'delete-button'));
      item.append(copy, actions); entryList.append(item);
    }
  }

  function makeAction(label, action, className = '') {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', action); return button;
  }

  async function previewRow(definition, row) {
    await showPreview(definition, effectiveRow(row), row.published_image_path, isPublished(definition, row));
  }

  async function previewForm() {
    const definition = definitions[dashboard.dataset.entity || 'members'];
    const values = formPayload(definition);
    const file = entryForm.elements.namedItem('upload')?.files?.[0];
    let image = '';
    if (file) {
      revokePreviewObjectUrl(); previewObjectUrl = URL.createObjectURL(file); image = previewObjectUrl;
    } else {
      image = await getPreviewImage(values.image_path, entryForm.dataset.publishedImagePath || '');
    }
    renderPreviewContent(definition, values, image);
    previewDialog.showModal();
  }

  async function showPreview(definition, row, publishedImagePath = '', isCurrentlyPublished = false) {
    const stagedPath = row.image_path || '';
    const image = await getPreviewImage(stagedPath, isCurrentlyPublished ? (publishedImagePath || '') : '');
    renderPreviewContent(definition, row, image);
    previewDialog.showModal();
  }

  async function getPreviewImage(privatePath, publicPath) {
    if (privatePath) {
      const { data, error } = await supabase.storage.from('draft-assets').download(privatePath);
      if (!error && data) { revokePreviewObjectUrl(); previewObjectUrl = URL.createObjectURL(data); return previewObjectUrl; }
    }
    if (publicPath) return supabase.storage.from('published-assets').getPublicUrl(publicPath).data.publicUrl;
    return '';
  }

  function renderPreviewContent(definition, row, image) {
    previewContent.replaceChildren();
    const card = document.createElement('article'); card.className = 'preview-card';
    if (image) { const img = document.createElement('img'); img.src = image; img.alt = ''; card.append(img); }
    const content = document.createElement('div'); content.className = 'preview-card-copy';
    const heading = document.createElement('h2'); heading.textContent = row[definition.titleField] || '（タイトル未入力）'; content.append(heading);
    const metaValue = row[definition.metaField];
    if (metaValue) { const meta = document.createElement('p'); meta.className = 'preview-meta'; meta.textContent = definition.metaField === 'starts_at' ? formatMeta(metaValue) : String(metaValue); content.append(meta); }
    for (const field of definition.fields) {
      if (field.type === 'file' || field.name === definition.titleField || field.name === definition.metaField) continue;
      const value = row[field.name]; if (!value) continue;
      const paragraph = document.createElement('p'); paragraph.textContent = String(value); content.append(paragraph);
    }
    card.append(content); previewContent.append(card);
  }

  function closePreview() { previewDialog.close(); previewContent.replaceChildren(); revokePreviewObjectUrl(); }

  async function saveEntry(event) {
    event.preventDefault();
    const definition = definitions[dashboard.dataset.entity || 'members'];
    const form = event.currentTarget;
    const editId = form.dataset.editId;
    const currentPublished = form.dataset.isPublished === 'true';
    const currentSourcePath = form.dataset.sourceImagePath || '';
    const previousDraftPath = form.dataset.existingDraftImagePath || '';
    let payload = formPayload(definition);
    const fileInput = form.elements.namedItem('upload');
    const file = fileInput?.files?.[0];
    let uploadedPath = '';
    if (file) {
      if (!validateImageInput(fileInput)) return;
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
      uploadedPath = `${definition.table}/${crypto.randomUUID()}.${extension}`;
      setMessage(dashboardMessage, '下書き画像を保存しています…');
      const { error } = await supabase.storage.from('draft-assets').upload(uploadedPath, file, { cacheControl: '60', upsert: false, contentType: file.type });
      if (error) {
        await removeOrQueue('draft-assets', uploadedPath, '下書き画像アップロード応答エラー後の確認');
        await loadCleanupQueue();
        return setMessage(dashboardMessage, `下書き画像を保存できませんでした: ${error.message}`, true);
      }
      if (definition.hasImage) payload.image_path = uploadedPath;
    } else if (definition.hasImage) payload.image_path = currentSourcePath;

    setMessage(dashboardMessage, '下書きを保存しています…');
    let result;
    if (editId && currentPublished) {
      result = await supabase.from('content_drafts').upsert({ content_table: definition.table, content_id: editId, payload, updated_at: new Date().toISOString() }, { onConflict: 'content_table,content_id' });
    } else if (editId) {
      result = await supabase.from(definition.table).update({ ...payload, updated_at: new Date().toISOString() }).eq('id', editId);
      if (!result.error) await supabase.from('content_drafts').delete().eq('content_table', definition.table).eq('content_id', editId);
    } else {
      result = await supabase.from(definition.table).insert({ ...payload, [definition.publicationField]: false });
    }
    if (result.error) {
      if (uploadedPath) await removeOrQueue('draft-assets', uploadedPath, 'DB保存失敗後の孤立した下書き画像');
      return setMessage(dashboardMessage, `下書きを保存できませんでした: ${result.error.message}`, true);
    }
    const replacedPrivatePath = previousDraftPath || currentSourcePath;
    if (replacedPrivatePath && replacedPrivatePath !== payload.image_path) {
      await removeIfUnreferenced('draft-assets', replacedPrivatePath, '差し替え済みの下書き画像');
    }
    setMessage(dashboardMessage, currentPublished ? '変更案を保存しました。公開中の内容は変わっていません。' : '下書きを保存しました。');
    resetEntryForm(); await loadEntries(); await loadCleanupQueue();
  }

  async function publishEntry(definition, row) {
    const source = effectiveRow(row);
    if (!window.confirm(`「${source[definition.titleField] || '(タイトルなし)'}」を公開しますか？`)) return;
    let nextPublicPath = '';
    const sourcePath = definition.hasImage ? (source.image_path || '') : '';
    if (definition.table === 'gallery_images' && !sourcePath) return setMessage(dashboardMessage, 'ギャラリー画像を選んでから公開してください。', true);
    const oldPublicPath = row.published_image_path || '';
    if (sourcePath) {
      const extension = /\.(jpg|jpeg|png|webp)$/i.exec(sourcePath)?.[1]?.toLowerCase() || 'img';
      nextPublicPath = `${definition.table}/${crypto.randomUUID()}.${extension}`;
      setMessage(dashboardMessage, '公開用画像を準備しています…');
      const { error } = await supabase.storage.from('draft-assets').copy(sourcePath, nextPublicPath, { destinationBucket: 'published-assets' });
      if (error) {
        await removeOrQueue('published-assets', nextPublicPath, '公開画像コピー応答エラー後の確認');
        await loadCleanupQueue();
        return setMessage(dashboardMessage, `画像を公開用へコピーできませんでした。下書きのままです: ${error.message}`, true);
      }
    }
    const update = {};
    for (const field of definition.fields) if (field.type !== 'file') update[field.name] = source[field.name] ?? (field.type === 'datetime-local' ? null : '');
    update[definition.publicationField] = true;
    update.updated_at = new Date().toISOString();
    if (definition.hasImage) {
      update.image_path = sourcePath;
      update.published_image_path = nextPublicPath;
    }
    const { error: clearError } = await supabase.from('content_drafts').delete().eq('content_table', definition.table).eq('content_id', row.id);
    if (clearError) {
      if (nextPublicPath) await removeOrQueue('published-assets', nextPublicPath, '変更案削除失敗後の公開用画像コピー');
      return setMessage(dashboardMessage, `公開前に変更案を確定できませんでした: ${clearError.message}`, true);
    }
    const { error } = await supabase.from(definition.table).update(update).eq('id', row.id);
    if (error) {
      const { error: restoreError } = await supabase.from('content_drafts').upsert({ content_table: definition.table, content_id: row.id, payload: source, updated_at: new Date().toISOString() }, { onConflict: 'content_table,content_id' });
      if (nextPublicPath) await removeOrQueue('published-assets', nextPublicPath, '公開DB更新失敗後の画像コピー');
      await loadCleanupQueue();
      return setMessage(dashboardMessage, `公開できませんでした。${restoreError ? '変更案の復元にも失敗しました。' : '変更案を復元しました。'} ${error.message}`, true);
    }
    if (oldPublicPath && oldPublicPath !== nextPublicPath) await removeIfUnreferenced('published-assets', oldPublicPath, '差し替え後の古い公開画像');
    const oldSourcePath = row.image_path || '';
    if (oldSourcePath && oldSourcePath !== sourcePath) await removeIfUnreferenced('draft-assets', oldSourcePath, '差し替え後の古い下書き画像');
    setMessage(dashboardMessage, '公開しました。'); await loadEntries(); await loadCleanupQueue();
  }

  async function unpublishEntry(definition, row) {
    const source = effectiveRow(row);
    if (!window.confirm(`「${source[definition.titleField] || '(タイトルなし)'}」を下書きに戻しますか？`)) return;
    const update = {};
    if (row.draft_data) for (const field of definition.fields) if (field.type !== 'file') update[field.name] = source[field.name] ?? (field.type === 'datetime-local' ? null : '');
    update[definition.publicationField] = false;
    update.updated_at = new Date().toISOString();
    if (definition.hasImage && row.draft_data?.image_path) update.image_path = row.draft_data.image_path;
    if (definition.hasImage) update.published_image_path = '';
    if (row.draft_data) {
      const { error: clearError } = await supabase.from('content_drafts').delete().eq('content_table', definition.table).eq('content_id', row.id);
      if (clearError) return setMessage(dashboardMessage, `変更案を確定できませんでした: ${clearError.message}`, true);
    }
    const { error } = await supabase.from(definition.table).update(update).eq('id', row.id);
    if (error && row.draft_data) {
      const { error: restoreError } = await supabase.from('content_drafts').upsert({ content_table: definition.table, content_id: row.id, payload: source, updated_at: new Date().toISOString() }, { onConflict: 'content_table,content_id' });
      if (restoreError) return setMessage(dashboardMessage, `下書きに戻せず、変更案の復元にも失敗しました: ${error.message} / ${restoreError.message}`, true);
    }
    if (error) return setMessage(dashboardMessage, `下書きに戻せませんでした: ${error.message}`, true);
    const publicPath = row.published_image_path || '';
    if (publicPath) await removeIfUnreferenced('published-assets', publicPath, '下書きに戻した公開画像');
    const oldSource = row.image_path || '';
    if (oldSource && oldSource !== update.image_path) await removeIfUnreferenced('draft-assets', oldSource, '下書きに戻した後の古い原本');
    setMessage(dashboardMessage, '下書きに戻しました。公開ページから除外しました。'); await loadEntries(); await loadCleanupQueue();
  }

  async function deleteEntry(definition, row) {
    const source = effectiveRow(row);
    if (!window.confirm(`「${source[definition.titleField] || '(タイトルなし)'}」を削除しますか？この操作は元に戻せません。`)) return;
    const hide = { [definition.publicationField]: false, updated_at: new Date().toISOString() };
    const { error: hideError } = await supabase.from(definition.table).update(hide).eq('id', row.id);
    if (hideError) return setMessage(dashboardMessage, `公開表示を停止できませんでした: ${hideError.message}`, true);
    const { error } = await supabase.from(definition.table).delete().eq('id', row.id);
    if (error) return setMessage(dashboardMessage, `公開表示は停止しましたが、レコードを削除できませんでした: ${error.message}`, true);
    const { error: revisionError } = await supabase.from('content_drafts').delete().eq('content_table', definition.table).eq('content_id', row.id);
    if (revisionError) return setMessage(dashboardMessage, `表示を止めて本文を削除しましたが、管理者用変更案の削除に失敗しました: ${revisionError.message}`, true);
    const assets = new Map();
    for (const [bucket, path] of [['draft-assets', row.image_path], ['draft-assets', row.draft_data?.image_path], ['published-assets', row.published_image_path]]) {
      if (path) assets.set(`${bucket}:${path}`, { bucket, path });
    }
    for (const asset of assets.values()) await removeIfUnreferenced(asset.bucket, asset.path, '削除したコンテンツの画像');
    setMessage(dashboardMessage, '削除しました。画像の削除に失敗した場合は、削除待ち一覧から再試行できます。'); await loadEntries(); await loadCleanupQueue();
  }

  async function getAssetReferenceState(bucket, path) {
    const isSourceBucket = bucket === 'draft-assets' || bucket === 'site-assets';
    for (const definition of Object.values(definitions)) {
      if (!definition.hasImage) continue;
      const { data, error } = await supabase.from(definition.table).select('image_path,published_image_path');
      if (error) return 'unknown';
      if ((data || []).some((row) => isSourceBucket ? row.image_path === path : row.published_image_path === path)) return 'referenced';
      if (isSourceBucket) {
        const { data: revisions, error: revisionError } = await supabase.from('content_drafts').select('payload').eq('content_table', definition.table);
        if (revisionError) return 'unknown';
        if ((revisions || []).some((revision) => revision.payload?.image_path === path)) return 'referenced';
      }
    }
    if (bucket === 'published-assets') {
      const { data, error } = await supabase.from('site_settings').select('hero_image_path').eq('id', 'main').maybeSingle();
      if (error) return 'unknown';
      if (data?.hero_image_path === path) return 'referenced';
    }
    return 'unreferenced';
  }

  async function removeIfUnreferenced(bucket, path, reason) {
    if (!path) return;
    const referenceState = await getAssetReferenceState(bucket, path);
    if (referenceState === 'referenced') return;
    if (referenceState === 'unknown') {
      const { error } = await supabase.from('asset_cleanup_queue').upsert({ bucket_id: bucket, object_path: path, reason: `参照を確認できないため保留: ${reason}` }, { onConflict: 'bucket_id,object_path' });
      if (error) setMessage(dashboardMessage, `画像の参照を確認できず、削除待ちにも登録できませんでした。Storageを確認してください: ${error.message}`, true);
      return;
    }
    await removeOrQueue(bucket, path, reason);
  }

  async function removeOrQueue(bucket, path, reason) {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (!error) {
      await supabase.from('asset_cleanup_queue').delete().eq('bucket_id', bucket).eq('object_path', path);
      return true;
    }
    const { error: queueError } = await supabase.from('asset_cleanup_queue').upsert({ bucket_id: bucket, object_path: path, reason }, { onConflict: 'bucket_id,object_path' });
    if (queueError) setMessage(dashboardMessage, `画像の整理に失敗しました。パス ${path} を控えて、後でStorageを確認してください。`, true);
    else setMessage(dashboardMessage, `画像 ${path} は削除待ちに登録しました。管理画面の一覧から再試行できます。`, true);
    return false;
  }

  async function loadCleanupQueue() {
    const panel = document.getElementById('cleanup-panel');
    const list = document.getElementById('cleanup-list');
    const { data, error } = await supabase.from('asset_cleanup_queue').select('*').order('created_at', { ascending: true });
    if (error) { panel.hidden = true; return; }
    list.replaceChildren();
    panel.hidden = !data?.length;
    for (const row of data || []) {
      const item = document.createElement('div'); item.className = 'cleanup-item';
      const label = document.createElement('span'); label.textContent = `${row.bucket_id}/${row.object_path} — ${row.reason}`;
      const button = makeAction('再試行', () => retryCleanup(row)); item.append(label, button); list.append(item);
    }
  }

  async function retryCleanupQueue() { await loadCleanupQueue(); }

  async function retryCleanup(row) {
    const referenceState = await getAssetReferenceState(row.bucket_id, row.object_path);
    if (referenceState !== 'unreferenced') return setMessage(dashboardMessage, referenceState === 'referenced' ? '現在参照されている画像のため、削除を中止しました。' : '参照状況を確認できないため、削除を中止しました。', true);
    const { error } = await supabase.storage.from(row.bucket_id).remove([row.object_path]);
    if (error) return setMessage(dashboardMessage, `削除を再試行できませんでした: ${error.message}`, true);
    await supabase.from('asset_cleanup_queue').delete().eq('id', row.id);
    setMessage(dashboardMessage, '画像を削除し、削除待ち一覧から外しました。'); await loadCleanupQueue();
  }

  async function loadSettings() {
    let { data, error } = await supabase.from('site_settings').select('recruiting,hero_image_path').eq('id', 'main').maybeSingle();
    heroColumnAvailable = !error;
    if (error) {
      const fallback = await supabase.from('site_settings').select('recruiting').eq('id', 'main').maybeSingle();
      data = fallback.data; error = fallback.error;
    }
    if (error) { settingsLoaded = false; return setMessage(dashboardMessage, `サイト設定を読み込めませんでした: ${error.message}`, true); }
    document.querySelector('#settings-form [name="recruiting"]').checked = data?.recruiting ?? true;
    currentHeroImagePath = heroColumnAvailable ? (data?.hero_image_path || '') : '';
    const heroInput = document.getElementById('hero-image-file');
    heroInput.disabled = !heroColumnAvailable;
    document.getElementById('hero-image-sql-hint').hidden = heroColumnAvailable;
    renderHeroSettingPreview(currentHeroImagePath);
    settingsLoaded = true;
  }

  function renderHeroSettingPreview(path) {
    const image = document.getElementById('hero-image-preview');
    const empty = document.getElementById('hero-image-empty');
    if (!path) {
      image.hidden = true; image.removeAttribute('src'); image.onerror = null;
      empty.hidden = false; return;
    }
    image.onerror = () => { image.hidden = true; empty.hidden = false; };
    image.src = supabase.storage.from('published-assets').getPublicUrl(path).data.publicUrl;
    image.hidden = false; empty.hidden = true;
  }

  async function saveSettings(event) {
    event.preventDefault();
    if (!settingsLoaded) return setMessage(dashboardMessage, '設定を読み込めていないため、保存できません。ページを再読み込みしてください。', true);
    const form = event.currentTarget;
    const recruiting = form.elements.namedItem('recruiting').checked;
    const fileInput = form.elements.namedItem('hero_image_file');
    const file = fileInput.files?.[0] || null;
    if (file && !heroColumnAvailable) return setMessage(dashboardMessage, 'メイン画像用の差分SQLをSupabaseに適用してからご利用ください。', true);
    if (file && !validateImageInput(fileInput)) return;

    const saveButton = document.getElementById('settings-save-button');
    saveButton.disabled = true;
    let draftPath = '';
    let publishedPath = '';
    let databaseSaved = false;
    const oldPath = currentHeroImagePath;
    try {
      if (file) {
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
        draftPath = `site-settings/hero/${crypto.randomUUID()}.${extension}`;
        setMessage(dashboardMessage, 'メイン画像を非公開領域へアップロードしています…');
        const { error: uploadError } = await supabase.storage.from('draft-assets').upload(draftPath, file, { cacheControl: '60', upsert: false, contentType: file.type });
        if (uploadError) {
          await removeOrQueue('draft-assets', draftPath, 'メイン画像アップロード応答エラー後の確認');
          await loadCleanupQueue();
          return setMessage(dashboardMessage, `画像をアップロードできませんでした: ${uploadError.message}`, true);
        }

        publishedPath = `site-settings/hero/${crypto.randomUUID()}.${extension}`;
        setMessage(dashboardMessage, '公開用画像を準備しています…');
        const { error: copyError } = await supabase.storage.from('draft-assets').copy(draftPath, publishedPath, { destinationBucket: 'published-assets' });
        if (copyError) {
          await removeOrQueue('published-assets', publishedPath, 'メイン画像コピー失敗後の確認');
          await removeOrQueue('draft-assets', draftPath, 'メイン画像コピー失敗後の一時画像');
          await loadCleanupQueue();
          return setMessage(dashboardMessage, `公開用画像を準備できませんでした。現在の画像は変更していません: ${copyError.message}`, true);
        }
      }

      const nextPath = file ? publishedPath : currentHeroImagePath;
      const values = { recruiting, updated_at: new Date().toISOString() };
      let result;
      if (file) result = await supabase.from('site_settings').upsert({ id: 'main', ...values, hero_image_path: nextPath });
      else result = await supabase.from('site_settings').update(values).eq('id', 'main');
      if (result.error) {
        if (publishedPath) await removeIfUnreferenced('published-assets', publishedPath, 'メイン画像DB保存失敗後の公開コピー');
        if (draftPath) await removeIfUnreferenced('draft-assets', draftPath, 'メイン画像DB保存失敗後の一時画像');
        await loadCleanupQueue();
        return setMessage(dashboardMessage, `サイト設定を保存できませんでした。現在の画像は維持しています: ${result.error.message}`, true);
      }

      databaseSaved = true;
      currentHeroImagePath = nextPath;
      fileInput.value = '';
      renderHeroSettingPreview(nextPath);
      setMessage(dashboardMessage, file ? 'メイン画像を更新しました。' : '募集状況を保存しました。');
      if (file) {
        if (draftPath) await removeIfUnreferenced('draft-assets', draftPath, 'メイン画像更新後の一時画像');
        if (oldPath && oldPath !== nextPath) await removeIfUnreferenced('published-assets', oldPath, '差し替え後の古いメイン画像');
        await loadCleanupQueue();
      }
    } catch (error) {
      if (!databaseSaved) {
        if (publishedPath) { try { await removeIfUnreferenced('published-assets', publishedPath, 'メイン画像保存失敗後の公開コピー'); } catch {} }
        if (draftPath) { try { await removeIfUnreferenced('draft-assets', draftPath, 'メイン画像保存失敗後の一時画像'); } catch {} }
      }
      try { await loadCleanupQueue(); } catch {}
      setMessage(dashboardMessage, databaseSaved ? '画像は保存されましたが、古い画像の整理に失敗しました。削除待ち一覧を確認してください。' : `サイト設定を保存できませんでした。現在の画像は維持しています: ${error.message}`, true);
    } finally {
      saveButton.disabled = false;
    }
  }
}

function formPayload(definition) {
  const data = new FormData(entryForm);
  const payload = {};
  for (const field of definition.fields) {
    if (field.type === 'file') continue;
    const value = data.get(field.name);
    if (field.type === 'datetime-local') payload[field.name] = value ? new Date(value).toISOString() : null;
    else payload[field.name] = String(value || '').trim();
  }
  if (definition.hasImage) payload.image_path = entryForm.dataset.sourceImagePath || '';
  return payload;
}

function effectiveRow(row) { return row.draft_data ? { ...row, ...row.draft_data } : row; }
function isPublished(definition, row) { return Boolean(row[definition.publicationField]); }
function validateImageInput(input) {
  const file = input?.files?.[0]; if (!file) return true;
  const allowed = ['image/jpeg','image/png','image/webp'];
  if (!allowed.includes(file.type)) { input.value = ''; setMessage(dashboardMessage, 'PNG・JPEG・WebPの画像を選んでください。', true); return false; }
  if (file.size > 8 * 1024 * 1024) { input.value = ''; setMessage(dashboardMessage, '画像は8MB以下にしてください。', true); return false; }
  return true;
}
function setMessage(element, message, isError = false) {
  element.textContent = message; element.classList.toggle('error', isError); element.classList.toggle('success', !isError && Boolean(message));
}
function formatMeta(value) {
  if (!value) return '';
  const date = new Date(value); return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ja-JP');
}
function toLocalDateTime(value) {
  const date = new Date(value); if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function revokePreviewObjectUrl() { if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl); previewObjectUrl = ''; }
