# Windows GPU PC 開発・検証マニュアル

本ドキュメントは、**Windows GPU PC 上の Antigravity 環境でシステム全体の開発・接続テストを行う手順**を解説します。

---

## 1. 事前準備 (開発に必要な環境)
- **Node.js**: v20.x 以上
- **Git**: 任意
- **Webブラウザ**: Chrome または Edge (最新版)
- **Unity 6 (6000.x)** (Unityを利用する場合) + UniVRM 1.0 + uLipSync

---

## 2. セットアップ ＆ 一括パッケージインストール

プロジェクトルートディレクトリ (`c:/Antigravity2/avator`) で以下を実行します。

```bash
# 依存パッケージの一括インストール
npm run setup
```

---

## 3. 各プロセスの起動手順

### Step 1: Local Gateway サーバーの起動
`gateway` ディレクトリで Node.js サーバーを起動します。

```bash
# gateway ディレクトリへ移動
cd gateway

# モックモード (API Key なしで動作確認) または Realtime API モードで起動
npm run dev
```

> **ポイント**: `gateway/.env` で `RUN_MODE=mock` に設定しておくと、API Keyなしのオフライン環境でも内蔵モックで動作確認できます。

### Step 2: React 運営コンソールの起動 (MacBook本体画面用UI)
`operator-console` ディレクトリで Vite 開発サーバーを起動します。

```bash
cd operator-console
npm run dev
```
起動後、ブラウザで `http://localhost:3000` を開くと、リアルタイム Transcript、ステータスモニター、商品手動切替画面が表示されます。

### Step 3: 3Dアバター動作確認 (Web Viewerでのテスト)
`unity-avatar-bridge/index.html` をブラウザで直接開くか、ローカルWebサーバーでプレビューします。
- ブラウザで `ws://localhost:8080` に接続され、3D VRMアバターのロードおよびマイク音声入力・音波解析リップシンク・字幕表示が直ちにテストできます。

---

## 4. Unity 6 での開発・動作確認 (Windows上)

1. Unity 6 で新しい 3D (URP) プロジェクトを作成
2. `UniVRM 1.0` および `uLipSync` パッケージをインポート
3. `unity-avatar-bridge/UnityScripts/` 内の `WebSocketClient.cs` および `AvatarStateController.cs` をプロジェクトにコピー
4. シーン内に VRM アバターを配置し、`AudioSource` と `WebSocketClient` をアタッチして Play ボタンを押すことで、Windows 上の Unity で接続動作確認完了。
