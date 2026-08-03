# Unreal Engine (UE5) アバター連携・移行検討書

**ドキュメントID**: UE-INTEGRATION-PLAN-001  
**作成日**: 2026年8月4日  
**ブランチ**: `202608040345`  
**対象**: 開発チーム・展示会テクニカルディレクター  

---

## 1. 概要と背景

既存実装では Webブラウザ上での Three.js (VRM) または Unity Bridge を想定していましたが、**3Dアバター本体が Unreal Engine (UE4 / UE5) で構築されている**ことが確認されました。

本ドキュメントでは、既存の **Gemini Live Gateway** および **Operator Console** の資産を100%活かしつつ、描画・アニメーション基盤を Unreal Engine へスムーズに移行・連携するためのシステム変更検討および設計ガイドラインをまとめます。

---

## 2. システムアーキテクチャへの影響評価

結論として、**Gateway サーバー (`gateway/`) および Operator Console (`operator-console/`) の改修は最小限（または不要）** です。

```
【変更不要】                     【変更不要】                   【新規連携・置換】
┌────────────────────────┐      ┌────────────────────────┐      ┌────────────────────────┐
│ Gateway Server         │      │ Operator Console       │      │ Unreal Engine (UE5)    │
│ (Node.js / WebSocket)  │◄────►│ (React / Vite)         │      │ 3D Avatar Application  │
│                        │      │                        │      │                        │
│ ・Gemini Live API      │      │ ・リアルタイムログ     │      │ ・MetaHuman / 3Dモデル │
│ ・StateManager         │      │ ・商品操作             │◄────►│ ・WebSocket Plugin     │
│ ・ToolHandler          │      │ ・割り込み操作         │  WS  │ ・Procedural Audio     │
│ ・ws://localhost:8080  │      └────────────────────────┘      │ ・Live Link / Morph    │
└────────────────────────┘                                      └────────────────────────┘
```

WebSocket プロトコルは標準化された JSON メッセージおよび Base64 PCM16 音声データであるため、接続クライアントが WebGL (Three.js) から Unreal Engine に変わっても Gateway 側のインターフェースはそのまま利用可能です。

---

## 3. Unreal Engine 連携の2大アプローチ検討

Unreal Engine と本システムを連携・運用するには以下の2つのアプローチが考えられます。展示会場の機材・グラフィック品質の要求に応じて選択します。

### アプローチ A：UE5 ネイティブスタンドアロン実行（推奨）

Unreal Engine のパッケージ化された実行ファイル (`.exe` または `.app`) を直接実行し、75インチディスプレイに出力します。

- **構成**:
  - **MacBook Air M4 (または Windows GPU PC)** で UE5 アプリを起動。
  - UE5 内部で WebSocket プラグイン (`WebSockets` C++ / Blueprint Plugin) を使用し、`ws://localhost:8080` に接続。
  - マイク入力および音声出力は UE5 内部（または OS 標準）で処理。

- **メリット**:
  - 最も遅延が少なく、MetaHuman 等の高画質シェーダー・ライティングが最高クオリティで動作。
  - Webブラウザの制限（メモリ上限やWebGLのパフォーマンス制限）を受けない。

- **デメリット**:
  - UE5 側で PCM16 オーディオストリームのデコードおよびマイクキャプチャの実装が必要。

---

### アプローチ B：Pixel Streaming + Web 埋め込み

Unreal Engine の画面を Pixel Streaming（WebRTC）でローカル Webブラウザに配信し、画面表示と音声処理は Web 側で行います。

- **構成**:
  - UE5 を Pixel Streaming モードでバックグラウンド実行。
  - Webブラウザ (`index.html`) が Pixel Streaming と WebSocket Gateway の両方に接続。

- **メリット**:
  - 音声処理（AudioWorklet リングバッファやマイク取得）は既存の `index.html` コードをそのまま流用可能。
  - アバターの描画のみが UE5 の高画質グラフィックスに置き換わる。

- **デメリット**:
  - Pixel Streaming シグナリングサーバーの起動が追加で必要。
  - レンダリング・エンコードの負荷が増加。

---

## 4. Unreal Engine 側で実装すべきコンポーネント仕様 (アプローチA選択時)

UE5 アプリケーション側で実装する主要コンポーネントおよび推奨プラグインは以下の通りです。

### 4.1 WebSocket 通信モジュール
- **標準機能 / プラグイン**: UE5 組み込み `WebSockets` モジュール (C++) または `WebSockets Blueprint Library` (Marketplace / Plugin)
- **接続先**: `ws://localhost:8080`
- **受信イベント処理**:
  - `AUDIO_DELTA`: 受信した Base64 文字列をバイナリ (PCM16 24kHz LE) にデコードし、オーディオバッファへ追加。
  - `STATE_CHANGE`: アバターの状態 (`IDLE`, `THINKING`, `SPEAKING`, `INTERRUPTED`) に応じて Animation Blueprint のステート変数を更新。
  - `TEXT_DELTA`: UMG (UE5 ユーザーインターフェース) の字幕テキストに反映。
  - `UI_EVENT` (`SHOW_MEDIA`): 画面上のメディア表示ウィジェットを更新。

---

### 4.2 音声再生とリップシンク (Lip-Sync)
- **音声デコード & 再生**:
  - `USoundWaveProcedural` または `Audio Engine Procedural Mesh/Stream` を使用し、24kHz PCM16 をキューイング再生。
- **リップシンク**:
  - **方法1 (推奨)**: Meta Sound / Audio Spectrum Analyzer を用いてリアルタイム音量を解析し、MetaHuman / アバターのモーフターゲット (JawOpen / Viseme) を駆動。
  - **方法2**: `OVRLipSync` (Unreal Engine Plugin) や `Meta Audio SDK` を使用して PCM16 音声から Viseme (あ・い・う・え・お) カーブを自動生成してフェイシャルアニメーションに適用。

---

### 4.3 アニメーションステート遷移 (AnimBP)
- **AnimState**:
  - `IDLE`: 呼吸・微振動・自然な視線移動 (LookAt)。
  - `THINKING`: 首を少し傾ける・考え込むポーズ。
  - `SPEAKING`: 手振りジェスチャー (Gesture Montages) + リップシンク活性化。
  - `INTERRUPTED`: 発話を中断し、即座に IDLE ポーズへ戻る。

---

## 5. 移行・変更ステップ（ロードマップ）

```
[Phase 1] アーキテクチャ確定
   ├─ アプローチA (ネイティブ実行) または アプローチB (Pixel Streaming) の決定
   └─ UE5 3Dアバタープロジェクトのフォーマット確認 (MetaHuman / 自作モーフ等)

[Phase 2] UE5 接続サンプルの構築 (unreal-avatar-bridge/)
   ├─ Gateway (ws://localhost:8080) への接続ブループリント / C++ クラス作成
   ├─ PCM16 音声ストリーム再生 (Procedural SoundWave) 実装
   └─ STATE_CHANGE イベントによるアニメーション遷移テスト

[Phase 3] 結合テスト
   ├─ Gateway ── (WebSocket) ── UE5 アバターの接続テスト
   ├─ 音声応答の遅延測定 (< 1.5秒目標)
   └─ 75インチディスプレイ表示確認

[Phase 4] 展示本番デプロイ
   ├─ run_mac_demo.sh / run_win_demo.bat に UE5 起動プロセスの組み込み
   └─ エコー防止およびトラブルシューティング手順の更新
```

---

## 6. 推奨設定とまとめ

1. **Gateway・Operator Console は一切変更不要**。既存の品質・安定性を維持したままアバター描画部のみを拡張できます。
2. アバターが Unreal Engine で構築されている場合、**MetaHuman 等の非常に高い表現力を活用できる**ため、展示会での視覚的インパクト（アイキャッチ効果）が大幅に向上します。
3. 今後の作業として、プロジェクト内に **`unreal-avatar-bridge/`** ディレクトリを作成し、UE5 用の接続スクリプト / プロジェクトサンプル・Blueprint 連携ガイドを追加することを推奨します。
