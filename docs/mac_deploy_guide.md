# MacBook Air M4 (32GB) 本番デプロイ＆稼働マニュアル (Unreal Engine 5 対応版)

本ドキュメントは、展示会本番機の **MacBook Air M4 (32GB)** または **Windows GPU PC** へ本システムをデプロイし、**Unreal Engine 5 (UE5) ネイティブスタンドアロンアバター** を2画面構成で運用する手順を解説します。

---

## 1. 事前準備

1. **Node.js** (v20以上) のインストール:
   ```bash
   brew install node
   ```
2. **Unreal Engine 5 (macOS Apple Silicon 版 / Windows 64-bit 版)** の準備
   - リポジトリの `unreal-avatar-bridge/` を UE5 プロジェクトの `Plugins/` フォルダへドラッグ＆ドロップしてビルド。

---

## 2. ディレクトリのコピー ＆ パッケージビルド

1. ターミナルで依存関係をインストール・ビルド：
   ```bash
   npm run setup
   npm run build
   ```

---

## 3. Unreal Engine 5 のビルド ＆ スタンドアロン実行 (.app / .exe の作成)

1. UE5 エディタで 3D アバタープロジェクトを開く。
2. `unreal-avatar-bridge` プラグインの `AvatarControllerComponent` をアバター Actor に追加。
3. **File > Package Project > macOS (Apple Silicon ARM64)** または **Windows (64-bit)** を選択。
4. ビルドを実行し、`UnrealAvatarExhibition.app` (または `.exe`) を作成。

---

## 4. 2画面ディスプレイ構成の設定

- **外部 75 インチ大型モニター (3840x2160 / 1920x1080)**:
  `UnrealAvatarExhibition.app` (または `.exe`) を全画面表示。
- **MacBook Air / PC 本体画面**:
  `operator-console` (`http://localhost:3000`) を表示し、ブーススタッフがリアルタイム対話ログ監視・手動商品切替・緊急割り込み操作を行う。

---

## 5. 展示会当日の本番一括起動手順

`run_mac_demo.sh` または個別ターミナルで起動します：

```bash
# 1. Gateway サーバー起動 (Google Gemini Live API 接続)
cd gateway
GOOGLE_API_KEY=your_google_api_key_here RUN_MODE=realtime npm start &

# 2. Operator Console 起動
cd operator-console
npm run dev &

# 3. Unreal Engine 5 ネイティブアバターアプリの全画面起動
open ../UnrealAvatarExhibition.app
```

---

## 6. トラブルシューティング ＆ 障害発生時の縮退運用

- **展示会 Wi-Fi 接続断絶時**:
  Gateway サーバーは自動的に `RUN_MODE=mock` モードへ切り替わります。
  外部回線が復旧するまで、定型 FAQ 回答および iPad / Operator Console からのスタッフ手動案内ボタンでブース運用を継続可能です。
