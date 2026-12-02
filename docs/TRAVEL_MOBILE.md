# スマホだけで開発を進める運用（海外・外出時）

Claude Code on the web（クラウド実行）を前提に、PCなしで進めるための手順。

## 出発前チェックリスト
- [ ] 未pushの変更をなくし、`main` を最新化
- [ ] CI（`api-import-check.yml` / `deploy.yml`）が `main` で緑
- [ ] Vercel のプレビューURLがPRごとに出ることを確認（スマホで見た目を確認できる）
- [ ] スマホのClaudeアプリで Code タブを開き、小さな修正→PRを1回試す
- [ ] GitHubモバイルアプリにログイン済み
- [ ] 旅行中の優先タスクを `docs/IMPLEMENTED_FEATURES.md` / BRD と照らして3つ以内に絞る

## 旅行中の進め方
1. 1回の指示は小さく（1PR = 1テーマ）。フロントは `app/`、APIは `server/` `api/` と範囲を指定する
2. Vercel プレビューURLをスマホで開いて挙動確認 → OKならマージ
3. ネイティブ（Capacitor）が絡む変更は PR に `needs-device-check` を付け、帰国後に確認

## スマホだけではやらないこと
- Firebase / Stripe / DB への操作・マイグレーション（CLAUDE.md の Safety Rules に従い事前承認が必要。旅行中は行わない）
- `secrets/` や環境変数の変更
- App Store / Google Play 提出作業

## 検証コマンド（cloud側で実行）
```bash
# API
npm ci && npm run check:api-import
# フロント
cd app && npm ci && npm run lint && npm test && npm run build
```
