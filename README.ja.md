# lazydsh

[![CI](https://github.com/cotapelu/lazydsh/actions/workflows/ci.yml/badge.svg)](https://github.com/cotapelu/lazydsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/lazydsh)](https://www.npmjs.com/package/lazydsh)

[English](README.md) | [简体中文](README.zh-CN.md) | 日本語

A lazier terminal UI for DeepSeek Harness.

![demo](assets/demo.png)

## 概要

lazydshは[DeepSeek Harness](https://deepseek.com/en/harness/)をバックエンドに動作するTUIです。DeepSeek HarnessをTUIで扱うための最小限の機能のみを搭載し、他のDSH向けTUIと比較して軽量に動作します。

lazydshはDSHのプラグイン**ではありません。**DSHのプロファイルを自分のプロセス内で起動するため、完全なDSHをインストールしなくてもプレーンなNodeで動作し、ホストのバージョンに結合しません。

## 特徴

### 軽量・高速

- **コールドスタート約122 ms** — 101行のDSHプロファイルの読み込みを待たずにシェルを描画。TUIに必要な14サービスだけがeager、33のプラグイン行は遅延読み込み
- **アイドル約2 ms / ストリーミング約5 ms** — コンポーネント単位の描画キャッシュ、インクリメンタル構文ハイライト、確定Markdownブロックの凍結
- **100 MB 未満のメモリ** — イベントソースのセッション、大きな出力の視覚的トランケーション

### スタンドアローン・プロバイダ非依存

DeepSeek、およびpi-aiがサポートする全プロバイダ（OpenAI、Anthropic、Google、OpenCode…）に加え、キー不要の無料レーン（`ofm-kilo`、`ofm-opencode`）も同梱。資格情報はTUIではなくDSHのストアに保存されます。

### インタラクティブモード

| 機能               | 状態                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| レイアウト         | ✅ Header / Transcript / Pending / Status / Widgets / Editor / Footer                                        |
| フッター           | ✅ トークン、キャッシュヒット率、コンテキスト使用率、モデル＋思考、gitブランチ、プロバイダ数、拡張ステータス |
| メッセージ         | ✅ Markdown、推論のライブストリーム、思考表示切替、OSC 133 zones、停止理由                                   |
| ステータス         | ✅ Working / Retry（カウントダウン）/ Compaction / Idle — DSHのセッションイベントに連動                      |
| モデルセレクタ     | ✅ 全プロバイダのファジー検索、scoped/all、現在マーク、デフォルト保存、接続テスト                            |
| セッションセレクタ | ✅ ファジー検索、scope/sort/name/path切替、複数削除（Space）、アーカイブ/名前変更                            |
| テーマ             | ✅ セマンティックトークン、ライブリロード、`default`/`light`パレット、選択の永続化                           |
| キーバインド       | ✅ 40アクション設定可能、ホットリロード、プラットフォーム別デフォルト                                        |
| ツール行           | ✅ 引数・差分・出力を1行で展開（承認パネルと同一エンジン）                                                   |
| Altスクリーン      | ✅ transcript検索（`Ctrl+Shift+F`）、選択コピー、URLクリック、マウススクロール                               |
| ログイン           | ✅ OAuth（デバイスコード）とAPIキー（TUIとCLIで同一の認証パス）                                              |
| 設定               | ✅ `/settings` — 終了確認、mermaidモード、画像設定を永続化                                                   |
| bashモード         | ✅ `!cmd` / `!!cmd` — DSHのexecutorでローカルシェル実行、展開可能な出力カード、ターン中でも動作              |

## インストール

Node.js 24.9.0以上が必要です。

```sh
# 最新版をインストール（npm不要）
curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash

# 特定バージョンを指定してインストール
curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash -s v0.2.40
```

GitHub Releasesから事前ビルド済みの `dist.tar.gz` をダウンロードし、`~/.local/bin/lazydsh` にインストールします。

> **注意**: `~/.local/bin` がPATHに含まれていない場合は追加してください：
> ```sh
export PATH="$PATH:$HOME/.local/bin"
> ```

## 使い方

```sh
lazydsh                     # インタラクティブTUI
lazydsh ask [prompt]        # 非インタラクティブに1リクエスト（stdin可）
lazydsh resume [session-id] # 保存された会話を継続
lazydsh login [provider]    # OAuthまたはAPIキーでログイン
lazydsh logout [provider]   # 保存済みの資格情報を削除
lazydsh upgrade             # 最新版に自己更新
```

フラグ: `--provider`、`--model`、`--effort`、`--permission`、`--cwd`、`--home`、
`--resume`、`--patch`、`--list`、`-v/--version`、`-h/--help`。

## キーバインド

`~/.config/lazydsh/keybindings.json` で設定可能（ホットリロード）。一部のアクションは既定未割り当てです：

| アクション            | 既定                           | 説明                                                         |
| --------------------- | ------------------------------ | ------------------------------------------------------------ |
| 割り込み / キャンセル | `Esc`                          | 実行中のターンをキャンセル、パネルを閉じる                   |
| クリア / 終了         | `Ctrl+C`                       | ドラフト Clear → ターン割り込み → 強制終了；アイドル時は終了 |
| 終了                  | `Ctrl+D`                       | エディタが空の時に終了（confirm-on-exit設定時は確認）        |
| サスペンド            | `Ctrl+Z`                       | バックグラウンドに送る；`fg`で復帰                           |
| モデルセレクタ        | `Ctrl+L`                       | モデルピッカーを開く                                         |
| モデル切替            | `Ctrl+P` / `Shift+Ctrl+P`      | 次 / 前のログイン済みプロバイダ                              |
| デフォルト保存        | `Ctrl+Enter`（ピッカー内）     | 起動時のデフォルトとして永続化                               |
| 接続テスト            | `Ctrl+T`（モデルピッカー内）   | 選択前にプロバイダ/モデルを検査                              |
| フォローアップ投入    | `Alt+Enter`                    | 現在のドラフトをキューに追加                                 |
| キューの復元          | `Alt+Up`                       | キューのメッセージをエディタに戻す                           |
| ツール展開            | `Ctrl+O`                       | ツール行の展開を切替                                         |
| 思考表示切替          | `Ctrl+T`                       | 推論ブロックの表示/非表示（ピッカー内の接続テストと競合）    |
| 思考レベル切替        | `Shift+Tab`                    | 推論effortを循環                                             |
| 思考セレクタ          | _(未割り当て)_                 | ビジュアルeffortピッカー（`/effort`でも）                    |
| 思考の保存            | `Ctrl+S`（effortピッカー内）   | ルートのeffortを永続化                                       |
| 外部エディタ          | `Ctrl+G`                       | `$EDITOR`で現在のテキストを開く                              |
| メッセージコピー      | `Ctrl+X`                       | 最後のアシスタントメッセージをコピー                         |
| 画像ペースト          | `Ctrl+V`                       | クリップボードからペースト                                   |
| 新規セッション        | _(未割り当て)_                 | 新しいセッションを開始（`/new`でも）                         |
| セッション再開        | _(未割り当て)_                 | セッションピッカー（`/resume`でも）                          |
| セッションツリー      | _(未割り当て)_                 | セッションツリー（`/tree`でも）                              |
| セッションアーカイブ  | `Ctrl+Backspace`（空エディタ） | アーカイブピッカー                                           |
| 複数削除              | `Shift+Ctrl+D`（ピッカー内）   | Spaceで選択した複数セッションをアーカイブ                    |

セッションピッカー: `↑/↓` 移動 · `Enter` 再開 · `Esc` 戻る · `Space` 複数選択 ·
`Ctrl+D` アーカイブ · `Ctrl+R` 名前変更 · `Tab` スコープ · `Ctrl+Shift+S` ソート ·
`Ctrl+N` 名前付きのみ · `Ctrl+P` パス表示。

## コマンド

| コマンド                                       | 説明                                         |
| ---------------------------------------------- | -------------------------------------------- |
| `/clear`                                       | transcriptを消去して新規セッション           |
| `/new`                                         | transcriptを保持したまま新規セッション       |
| `/resume`                                      | 継続するセッションを選択                     |
| `/cd`                                          | 作業ディレクトリを選択                       |
| `/permission [preset]`                         | 権限プリセットの表示・選択                   |
| `/model`                                       | プロバイダとモデルを選択                     |
| `/login [provider]` / `/logout [provider]`     | 資格情報                                     |
| `/file <path> \| clear`                        | ファイル/画像の添付・解除                    |
| `/effort [level]`                              | 推論effortピッカー（Ctrl+Sでデフォルト保存） |
| `/name` / `/rename [title]`                    | セッション名を変更                           |
| `/fork` / `/clone`                             | 完了ターンから分岐 / 最新ターンから分岐      |
| `/archive` `/restore` `/pin` `/unpin`          | セッション管理ピッカー                       |
| `/ps` `/stop`                                  | バックグラウンドジョブ                       |
| `/session` `/status`                           | セッションID / モデル・使用量・上限          |
| `/compact`                                     | 履歴を要約（DSHネイティブ）                  |
| `/plan [off\|message]`                         | プランモード（DSHネイティブ）                |
| `/goal …`                                      | セッションゴール（DSHネイティブ）            |
| `/feedback <text>`                             | 品質フィードバック（DSHネイティブ）          |
| `/export [path.zip]`                           | セッションをZIP出力（DSHネイティブ）         |
| `/dsh <cmd>`                                   | DSHネイティブコマンドを実行                  |
| `/settings` `/scoped-models` `/config` `/tree` | パネル                                       |
| `/trust` `/import` `/reload` `/changelog`      | パネル                                       |
| `/bug` `/share` `/copy` `/hotkeys` `/debug`    | ユーティリティ                               |
| `/quit`                                        | lazydshを終了                                |

未知の `/コマンド` はDSHのネイティブレジストリにフォールスルーします（プロファイルのプラグインが追加可能）。

## テーマ

セマンティックトークン、ライブリロード、選択は `~/.config/lazydsh/theme.json` に永続化されます。組み込みパレットは **default** と **light** の2つです。

- `/settings` → Appearance → Theme — ライブプレビュー付きピッカー
- ピッカーの **auto (follow terminal)** 行は `<light>/<dark>` ペアを永続化しますが、現在はスタブです（既知の制限を参照）

## ツール行

各ツール呼び出しは1行の展開可能な行として描画されます：引数、生成された差分、出力のプレビュー。承認パネルと同じエンジン（`detail.ts`）が動くため、承認する内容と表示される内容が一致します。行をクリックするか `Ctrl+O` で展開。

## ステータス行

| 状態       | 表示                                                                    |
| ---------- | ----------------------------------------------------------------------- |
| Working    | スピナー＋メッセージ（キャンセル中は`Stopping`、推論中は`Thinking`）    |
| Retry      | `Retrying (attempt/max) in Ns…` ライブカウントダウン — DSHの`llm/retry` |
| Compaction | `Compacting context…` / `Auto-compacting…` — DSHの`compaction/*`        |
| Idle       | `Ready · N queued`                                                      |

## 拡張ウィジェット

ウィジェットはエディタの上/下に登録でき、フッターに1行のステータスを出せます：

```typescript
widgetRegistry.register({
  id: 'my-widget',
  position: 'above',
  priority: 10,
  component,
  status: () => 'ready', // オプションのフッターステータス
  handleShortcut: (data) => false, // オプションのキーフック
});
```

## 設定ファイル

| ファイル                             | 目的                                     |
| ------------------------------------ | ---------------------------------------- |
| `~/.config/lazydsh/keybindings.json` | カスタムキーバインド（ホットリロード）   |
| `~/.config/lazydsh/theme.json`       | 選択中のテーマ（`{"theme":"light"}` 等） |
| `~/.config/lazydsh/settings.json`    | UI設定（`confirmExit`、mermaid、画像）   |
| `$DSH_HOME/lazydsh-model.json`       | 最後のプロバイダ/モデル/effort           |
| `$DSH_HOME/cache/lazydsh/tui.log`    | コンソール出力のキャプチャ               |

## プロバイダ

DeepSeekがデフォルトルートです。`lazydsh --list` で正確なカタログを表示します。pi-aiの全プロバイダに加え、カスタムルートもあります：

| ルート                                                                                       | ID                              | 認証方法                     |
| -------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------- |
| DeepSeek                                                                                     | `deepseek-official`, `deepseek` | APIキー                      |
| Kilo Gateway                                                                                 | `kilo`                          | APIキー                      |
| OFM Kilo Free                                                                                | `ofm-kilo`                      | なし（キー不要の無料プール） |
| OFM OpenCode Free                                                                            | `ofm-opencode`                  | なし（キー不要の無料プール） |
| OpenAI / Codex                                                                               | `openai`, `openai-codex`        | APIキー / OAuth              |
| Anthropic                                                                                    | `anthropic`                     | APIキー、OAuth               |
| Google（+Vertex）                                                                            | `google`, `google-vertex`       | APIキー                      |
| OpenCode Go/Zen                                                                              | `opencode-go`, `opencode`       | APIキー                      |
| OpenRouter、Radius、xAI、Meta、Mistral、Moonshot、Z.AI、Qwen、Xiaomi、Kimi、NVIDIA、MiniMax… | `--list`を参照                  | APIキー（一部OAuth）         |

2つの無料レーンはサードパーティの無料ティアを利用します。上流プロバイダがプロンプトをログに記録する場合があり、OpenCodeレーンはセッション/IP単位でメータリングされます。初回出現時に一度だけ通知を表示します。

## アーキテクチャ

`src/` に168個のTypeScriptファイル、3層＋2つのルートコントラクト：

```
src/
├── cli.ts, plugin.ts                    # 配線: CLI → boot → appプラグイン（ルート4ファイル）
├── runtime/contract.ts, runtime-events.ts   # コントラクト（型のみ / イベントunion）
├── runtime/ (60)                        # DSHブリッジ + 2フェーズブート + カスタムプロバイダ
│   └── custom-providers/ofm-provider/   # 無料レーン転送ポート（一部未マウント）
├── interactive-mode/ (101)              # TUI
│   ├── ui.ts（953行）+ 抽出された8つの ui-*.ts モジュール
│   ├── components/ (37) · theme/ · utils/ (5)
└── utils/ (3)                           # 共有純粋ヘルパー
```

`interactive-mode/` はコントラクト、`utils/`、`runtime/` をインポート可。`runtime/` はTUIをインポートしません（ESLintの`no-restricted-imports`で強制）。詳細: `CAUTRUC.md`、アーキテクチャ: `ARCH.md`、既知の問題: `AUDIT.md`。

## 開発

```bash
npm run check    # format + lint + types（warning zeroである必要あり）
npm test         # 201テスト、52ファイル
npm run build    # vite-plusバンドル → dist/
node dist/cli.mjs --version
```

ドキュメント: `AGENTS.md`（パターン）· `ARCH.md`（アーキテクチャ）· `CAUTRUC.md`（ファイルマップ）·
`TODO.md`（バックログ）· `AUDIT.md`（検証済み所見）。

## bashモード

行頭に `!` を付けるとDSHのシェル経由でローカル実行します（プロファイルのサンドボックスポリシーが適用）。`!!` は会話に出力を含めません：

```
!cargo build          # 実行；出力は次のプロンプトに乗る
!!curl -s api/health  # 実行；モデルには何も送られない
```

各実行は展開可能なカード（ANSI除去済み出力、終了コードピル、トランケーション時のスピルパス）として描画され、ターン実行中でも動作します。

## 既知の制限

正式なリストは `AUDIT.md`（v3）を参照。主な項目：

- **UX:** テーマ作成UI；「auto (follow terminal)」テーマ行はスタブ；ユーザーテーマディレクトリ（`themes/*.json`）は文書にあるが未実装；`/scoped-models` の選択はセッション限定（永続化も循環にも未接続）；`/tree` は行の表示のみ（ジャンプ/分岐なし）；`/share` はプレースホルダURLを返す；configエディタパネルは名前空間の列挙のみ。
- **正確性（修正中、AUDIT.mdのP0参照）:** 有料KiloルートでAuthorizationヘッダが落ちる；ツリー/スコープパネルのキーバインドが死んでいる（`getKeybindings()` vs `getAppKeybindings()`）；`formatAge()`が`0h`を表示；フッターのgitスポーンにエラーハンドラなし；プロンプト送信ごとの資格情報二重プローブ；ブート失敗後にプロンプトテキストが失われる。
- **デッドコード:** `src/`の約25%はインポート検証済みのデッドコード — 主に未マウントのOFM pi-extensionポート（ガード、token-saver、チェーン）、`ui_before_refactor.ts`、`config-selector.ts`。

## ライセンス

[MIT](LICENSE)

## 謝辞

以下のオープンソースプロジェクトのコードを基に構築されています（すべてMITライセンス）：

- [pi-mono](https://github.com) by Mario Zechner
- [oh-my-pi](https://github.com) by Can Bölük & Stencil Labs, Inc.
- [deepseek-harness (dsh)](https://github.com) by DeepSeek
- [lazydsh](https://github.com) by Yusuke Nakada
- [senpi](https://github.com) by Yeongyu Kim
- [dsh-our-free-model](https://github.com) by Ebony-Vinyl
- [oh-my-claudecode](https://github.com) by Yeachan Heo
