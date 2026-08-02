# MacBook Air M4 (32GB) 本番デプロイ＆稼働マニュアル

本ドキュメントは、Windows GPU PC で完成させたプロジェクトを、**展示会本番機の MacBook Air M4 (32GB) へ移植・デプロイして2画面運用する手順**を解説します。

---

## 1. MacBook Air M4 の事前準備

1. **Node.js** (v20以上) のインストール:
   ```bash
   brew install node
   ```
2. **Unity 6 (macOS Apple Silicon 版)** のインストール (UnityプロジェクトをMac上でビルドする場合)

---

## 2. ディレクトリのコピー ＆ パッケージビルド

1. Windows上の `avator` ディレクトリ全体を MacBook Air へコピー（Git または USBドライブ）。
2. ターミナルで依存関係をインストール・ビルド：
   ```bash
   cd avator
   npm run setup
   npm run build
   ```

---

## 3. Unity 6 での macOS ビルド (.app の作成)

1. Unity 6 (macOS版) で `unity-avatar-bridge` のUnityプロジェクトを開く。
2. **File > Build Settings** を開く。
3. Platform で `macOS` を選択。
4. Architecture を `Apple Silicon (ARM64)` に指定。
5. **Build** を実行し、`3DAvatarExhibition.app` を作成。

---

## 4. 2画面ディスプレイ構成の設定

MacBook Air M4 は本体ディスプレイ + 外部ディスプレイ (最大2台) を同時出力できます。

- **外部大型モニター (1920x1080 30fps)**:
  `3DAvatarExhibition.app` (または `unity-avatar-bridge/index.html`) を全画面表示。
- **MacBook Air 本体画面**:
  `operator-console` (`http://localhost:3000`) を表示し、ブーススタッフがリアルタイム対話ログ監視・手動商品切替・緊急割り込み操作を行う。

---

## 5. 展示会当日の本番一括起動手順

`run_mac_demo.sh` または個別にターミナルで起動します：

```bash
# 1. Gateway サーバー起動
cd gateway
RUN_MODE=realtime OPENAI_API_KEY=sk-xxxx... npm start &

# 2. Operator Console 起動
cd operator-console
npm run dev &

# 3. Unity 3D Avatar App 起動 (外部ディスプレイ側で全画面化)
open ../3DAvatarExhibition.app
```

---

## 6. トラブルシューティング ＆ 障害発生時の縮退運用

- **展示会 Wi-Fi 接続断絶時**:
  Gateway サーバーは 自動的に `RUN_MODE=mock` またはローカル FAQ モードへ切り替わります。
  外部回線が復旧するまで、事前の `faq.json` 定型回答およびスタッフ手動案内ボタンでブース運用を継続可能です。
