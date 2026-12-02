# Portagioie ファンサイト

FFXIVフリーカンパニーPortagioieの非公式ファンサイトです。白・アイボリーとシャンパンゴールドを基調とした、PC・スマートフォン対応のサイトです。

## 現在の準備状況

- Supabaseプロジェクトの初期設定、管理者ユーザー作成、`site_admins`へのUID登録は完了しています。
- `config.js`にSupabase Project URLとPublishable keyを設定しています。
- `schema.sql`と、関数権限・ギャラリーの`updated_at`列を補う差分SQLはSupabaseへ適用済みです。
- GitHubへのアップロードとGitHub Pagesでの公開はまだです。
- ローカル環境での画面確認は未実施です。公開後に、訪問者と管理者の両方で動作確認する予定です。

## 主なファイル

- `index.html` — 公開ページ
- `styles.css` — 公開ページのデザインとレスポンシブ表示
- `app.js` — ページ切り替え、ヘッダー、スマートフォン用メニュー
- `public-data.js` — Supabaseから公開済みデータを読み込み
- `admin.html` / `admin.js` / `admin.css` — 管理者ログイン、コンテンツ管理、プレビュー
- `supabase-client.js` — Supabaseクライアントの初期化
- `config.js` — Supabase Project URLとPublishable key
- `supabase/schema.sql` — 新規プロジェクト用のテーブル、RLS、Storage設定
- `supabase/migrations/20261202_admin_function_gallery_updated_at.sql` — 管理者確認関数の権限とギャラリー列の差分
- `supabase/migrations/20261202_draft_publish.sql` — 既存データベースを移行する場合のSQL
- `SETUP.md` — Supabase設定、移行、公開後の確認手順

## 下書き・公開と画像

メンバー、ギャラリー、イベント、日記、お知らせは下書きと公開済みを分けます。新規登録は下書きで、管理者がプレビューしてから公開します。公開済み項目の編集は管理者専用の`content_drafts`に変更案として保存し、公開操作までは公開中の内容を保ちます。

画像の原本は非公開の`draft-assets`に保存し、公開時に`published-assets`へコピーします。公開画像バケットは公開閲覧可能なため、公開してよい画像だけを置いてください。下書き画像は管理者だけが取得・プレビューできます。

## GitHub Pagesへの公開

Pagesのサイトファイルはプロジェクト直下にあります。`index.html`を公開ページとして使い、管理画面は`admin.html`から開きます。`config.js`はブラウザーから読み込まれるため、Publishable keyのみを設定してください。`service_role`キー、secret key、パスワードは絶対に記載しないでください。

公開に必要なファイル:

- `index.html`
- `styles.css`
- `app.js`
- `public-data.js`
- `admin.html`
- `admin.css`
- `admin.js`
- `supabase-client.js`
- `config.js`

設定・運用資料として、`README.md`、`SETUP.md`、`supabase/`内のSQLもリポジトリに含められます。SQLはGitHub Pagesの実行には必要ありません。適用済みSQLを再実行せず、既存環境向け移行SQLは対象データベースの状態を確認してから使用してください。特に移行SQLはStorageのポリシーを置き換えるため、Portagioie専用のSupabaseプロジェクトでのみ使用してください。

`work/`はローカル確認用サーバーとログのため、GitHub Pagesの公開対象から除外してください。ログは公開に不要です。ファイルは削除せず、アップロード時に選択対象から外します。

公開後、Supabase AuthenticationのSite URLとRedirect URLsをGitHub Pagesの実際のURLに設定し、公開ページ・管理者ログイン・下書き画像・公開／非公開切り替えを確認してください。

## 権利表示

サイトはFFXIVの非公式ファンサイトです。画像を掲載する前に、写っているメンバー本人の許可と[スクウェア・エニックスの著作物利用条件](https://support.jp.square-enix.com/rule.php?id=5381&la=0&tag=authc)を確認してください。
