# 3D アバター展示会システム — 実装詳細設計書

**プロジェクト名**: Avatar Exhibition System  
**リポジトリ**: https://github.com/kuronekopr/avatar-exhibition-system  
**バージョン**: 1.0.0  
**作成日**: 2026-08-03  

---

## 目次

1. [システム概要](#1-システム概要)
2. [アーキテクチャ全体図](#2-アーキテクチャ全体図)
3. [コンポーネント詳細設計](#3-コンポーネント詳細設計)
4. [Gemini Live API プロトコル仕様](#4-gemini-live-api-プロトコル仕様)
5. [音声エンジン設計](#5-音声エンジン設計)
6. [状態管理設計](#6-状態管理設計)
7. [WebSocket メッセージプロトコル](#7-websocket-メッセージプロトコル)
8. [Function Calling 設計](#8-function-calling-設計)
9. [エコーフィードバック防止設計](#9-エコーフィードバック防止設計)
10. [データベース設計](#10-データベース設計)
11. [Operator Console UI 設計](#11-operator-console-ui-設計)
12. [環境設定とデプロイ](#12-環境設定とデプロイ)
13. [既知の制約と設計判断の背景](#13-既知の制約と設計判断の背景)

---

## 1. システム概要

### 目的

展示会ブースにおいて、訪問者とリアルタイム音声で会話できる **3D アバターアシスタント**を実現するシステム。Google Gemini Live API（ネイティブ音声モデル）を活用し、商品案内・スタッフ呼び出し・メディア表示を自動的に行う。

### 技術要件

| 項目 | 仕様 |
|:--|:--|
| 音声入力 | PCM16 / 16kHz / Mono / Little-endian |
| 音声出力 | PCM16 / 24kHz / Mono / Little-endian |
| 応答遅延目標 | < 1.5 秒（音声認識 → 音声再生開始まで） |
| 同時接続クライアント | 複数（アバタービューア + Operator Console） |
| オフライン対応 | MOCK モード（API キー不要） |

---

## 2. アーキテクチャ全体図

```
┌─────────────────────────────────────────────────────────────────┐
│                      BROWSER LAYER                              │
│                                                                 │
│  ┌──────────────────────────────┐  ┌────────────────────────┐  │
│  │  Avatar Viewer               │  │  Operator Console      │  │
│  │  (unity-avatar-bridge/       │  │  (operator-console/    │  │
│  │   index.html)                │  │   src/App.tsx)         │  │
│  │                              │  │                        │  │
│  │  ┌──────────────────────┐   │  │  ・状態モニター         │  │
│  │  │ Three.js + @pixiv/   │   │  │  ・TRANSCRIPT ログ     │  │
│  │  │ three-vrm            │   │  │  ・商品/メディア操作    │  │
│  │  │ (3D VRM Avatar)      │   │  │  ・テキスト送信        │  │
│  │  └──────────────────────┘   │  │  ・スタッフ割り込み    │  │
│  │  ┌──────────────────────┐   │  └────────────────────────┘  │
│  │  │ AudioWorklet          │   │                              │
│  │  │ Ring Buffer 30s       │   │                              │
│  │  │ (PCM16 → Float32)    │   │                              │
│  │  └──────────────────────┘   │                              │
│  │  ┌──────────────────────┐   │                              │
│  │  │ ScriptProcessorNode   │   │                              │
│  │  │ Mic → PCM16 Base64   │   │                              │
│  │  └──────────────────────┘   │                              │
│  └──────────────────────────────┘                              │
│           WebSocket (ws://localhost:8080)                       │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      GATEWAY LAYER (Node.js)                    │
│                      gateway/src/index.ts                       │
│                                                                 │
│  ┌────────────────┐  ┌─────────────┐  ┌──────────────────────┐ │
│  │ StateManager   │  │ DBService   │  │ ToolHandler          │ │
│  │                │  │             │  │                      │ │
│  │ ・状態管理     │  │ ・products  │  │ ・search_product     │ │
│  │ ・ログ管理     │  │ ・faq       │  │ ・show_product_media │ │
│  │ ・Pub/Sub      │  │ ・search    │  │ ・request_human_staff│ │
│  └────────────────┘  └─────────────┘  └──────────────────────┘ │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │ GeminiLiveService                                        │   │
│  │                                                          │   │
│  │  ・BidiGenerateContent WebSocket 管理                    │   │
│  │  ・Setup メッセージ送信（systemInstruction / tools）     │   │
│  │  ・音声チャンク送信 (realtimeInput.mediaChunks)         │   │
│  │  ・サーバーメッセージ解析・ルーティング                   │   │
│  │  ・Function Call 重複排除・一括レスポンス                │   │
│  │  ・自動再接続（最大 3 回、fatal code を除く）           │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼ WSS (TLS)
┌─────────────────────────────────────────────────────────────────┐
│                  GOOGLE GEMINI LIVE API                         │
│                                                                 │
│  Endpoint: wss://generativelanguage.googleapis.com/ws/          │
│    google.ai.generativelanguage.v1beta                          │
│    .GenerativeService.BidiGenerateContent                       │
│                                                                 │
│  Model: gemini-2.5-flash-native-audio-preview-12-2025           │
│  ・Built-in VAD (Voice Activity Detection)                      │
│  ・Native Audio Output (responseModalities: ['AUDIO'])          │
│  ・Function Calling サポート                                    │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. コンポーネント詳細設計

### 3.1 Gateway (`gateway/src/`)

#### `index.ts` — エントリポイント

**責務**:
- HTTP サーバー（ポート 8080）
- WebSocket サーバー (`ws` ライブラリ)
- 全クライアントへのブロードキャスト
- Gemini Live API との接続管理

**提供 HTTP エンドポイント**:

| パス | メソッド | 内容 |
|:--|:--|:--|
| `/` または `/app` | GET | Avatar Viewer HTML を配信 |
| `/health` | GET | `{ status, run_mode, model, state }` を返すヘルスチェック |

**WebSocket Hub の設計**:

```typescript
// 接続時: 初期状態スナップショット送信
ws.send(JSON.stringify({
  type: 'INIT_STATE',
  state, logs, mediaUrl, products, faqs, runMode, model
}));

// メッセージルーティング
switch (data.type) {
  case 'AUDIO_INPUT':        → geminiService.sendAudioChunk()
  case 'TEXT_INPUT':         → geminiService.sendUserTextMessage()
  case 'MANUAL_STATE_CHANGE':→ stateManager.setState()
  case 'TRIGGER_INTERVENTION':→ stateManager / broadcast
  case 'TRIGGER_MEDIA':      → stateManager.setMedia() / broadcast
}
```

**ブロードキャスト分離設計**（重複ログ防止）:

```typescript
stateManager.subscribe((state, lastLog) => {
  if (lastLog) {
    // addLog() 呼び出し → LOG_ENTRY のみ送信
    broadcast({ type: 'LOG_ENTRY', log: lastLog });
  } else {
    // setState() 呼び出し → STATE_CHANGE のみ送信（ログなし）
    broadcast({ type: 'STATE_CHANGE', state, mediaUrl });
  }
});
```

> [!IMPORTANT]
> `addLog()` と `setState()` はどちらも `notify()` を呼ぶが、イベントタイプを分けることで Operator Console での二重ログ表示を防止している。

---

#### `gemini_live.ts` — Gemini Live API クライアント

**接続フロー**:

```
connect()
  │
  ├─ isMockMode? → MOCK モードで終了
  │
  └─ new WebSocket(WS_ENDPOINT?key=API_KEY)
       │
       on('open') → sendSetup(modelPath)
       │             ・BidiGenerateContentSetup
       │             ・generationConfig (sampleRate, responseModalities)
       │             ・systemInstruction (日本語専用プロンプト)
       │             ・tools (functionDeclarations)
       │
       on('message') → handleServerMessage()
       │
       on('close') → 非致命的コード → reconnect() (最大 3 回)
                   → 致命的コード → MOCK モードへフォールバック
```

**致命的エラーコード**（再接続しない）:

| コード | 意味 |
|:--|:--|
| 4000 | 無効なセッション |
| 4001 | 認証エラー |
| 4003 | アクセス禁止 |
| 4004 | モデルが見つからない |
| 4005 | レート制限 |
| 1008 | ポリシー違反 |

**サーバーメッセージ処理 (`handleServerMessage`)**:

```
受信メッセージ
  │
  ├─ [setupComplete]       → セッション確立ログ
  │
  ├─ [serverContent]
  │    ├─ interrupted      → setState('INTERRUPTED')
  │    ├─ modelTurn.parts
  │    │    ├─ audio chunk → onAudioDeltaCallback(base64)
  │    │    └─ text        → currentTextBuffer に蓄積
  │    └─ turnComplete     → addLog('avatar', buffer) → setState('IDLE')
  │
  ├─ [inputTranscript]     → setState('THINKING') → addLog('user', text)
  │
  ├─ [toolCall.functionCalls]
  │    ├─ 重複排除 (ID/name でフィルタ)
  │    ├─ 全ツール実行 (並列ではなく順次)
  │    └─ 全レスポンスを 1 つの toolResponse に統合して送信
  │
  └─ [error]               → ログ記録
```

**Setup メッセージ構造**:

```typescript
{
  setup: {
    model: "models/gemini-2.5-flash-native-audio-preview-12-2025",
    generationConfig: {
      responseModalities: ["AUDIO"],    // ネイティブ音声モデルは AUDIO のみ
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: "Aoede" }
        }
      }
    },
    systemInstruction: {
      parts: [{
        text: "必ず日本語のみで回答してください。..."
      }]
    },
    tools: functionDeclarations   // Function Calling 定義
  }
}
```

---

#### `state_manager.ts` — 状態管理

**StateManager クラス**:

```typescript
type AvatarState = 'IDLE' | 'GREETING' | 'LISTENING' 
                 | 'THINKING' | 'SPEAKING' | 'PRESENTING' | 'INTERRUPTED';

interface LogEntry {
  id: string;          // "log-{timestamp}-{random}"
  timestamp: string;   // "HH:MM:SS" (ja-JP locale)
  speaker: 'user' | 'avatar' | 'system';
  text: string;
  state?: AvatarState; // ログ記録時のアバター状態
}
```

**Pub/Sub メカニズム**:

```typescript
// addLog() → notify(entry) → listeners(state, entry)
// setState() → notify()    → listeners(state, undefined)
```

ログは最大 200 件保持（古いものは FIFO で削除）。

---

#### `tool_handler.ts` — Function Calling 実行

**定義済みツール**:

| ツール名 | 目的 | 必須引数 |
|:--|:--|:--|
| `search_product` | 商品 DB 検索 | `question` |
| `show_product_media` | モニターに商品画像表示 | `product_id` |
| `request_human_staff` | ブーススタッフ呼び出し | `reason` |

**`search_product` の副作用**:  
検索結果に `media_url` が含まれる場合、自動的に `SHOW_MEDIA` UI イベントを発行する。

---

#### `db_service.ts` — ローカルデータベース

**データソース**: `gateway/data/products.json`, `gateway/data/faq.json`（JSON ファイル、起動時にメモリにロード）

**商品検索アルゴリズム**: キーワードの部分一致（大文字/小文字・日英両対応）。信頼度スコア (`confidence`) を返し、モデルが回答の確実性を判断できるようにする。

---

### 3.2 Avatar Viewer (`unity-avatar-bridge/index.html`)

単一 HTML ファイル。CDN から以下のライブラリを読み込む:
- **Three.js** r128: 3D レンダリング
- **@pixiv/three-vrm**: VRM 形式アバター制御
- **AudioWorklet**: ギャップレス PCM16 再生

#### 主要モジュール

| モジュール | 実装箇所 | 役割 |
|:--|:--|:--|
| シーン初期化 | `initScene()` | Three.js / WebGL / VRM ロード |
| WebSocket | `initWebSocket()` | Gateway との接続・メッセージ処理 |
| リップシンク | `animate()` | AnalyserNode の音量 → `aa` モーフターゲット |
| マイク入力 | mic-btn click | ScriptProcessorNode → PCM16 → AUDIO_INPUT 送信 |
| 音声再生 | `enqueueAudio()` | Base64 PCM16 → AudioWorklet ring buffer |

---

### 3.3 Operator Console (`operator-console/src/App.tsx`)

**技術スタック**: React 18 + TypeScript + Vite + TailwindCSS

**状態 (React State)**:

```typescript
const [avatarState, setAvatarState] = useState<AvatarState>('IDLE');
const [logs, setLogs] = useState<LogEntry[]>([]);
const [currentMedia, setCurrentMedia] = useState<string | null>(null);
const [products, setProducts] = useState<Product[]>([]);
const [runMode, setRunMode] = useState<string>('realtime');
```

**受信イベントハンドリング**:

```typescript
switch (data.type) {
  case 'INIT_STATE':   → 全ステートを初期化
  case 'STATE_CHANGE': → avatarState, mediaUrl を更新
  case 'LOG_ENTRY':    → logs に 1 件追加
  case 'UI_EVENT':     → currentMedia を更新
}
```

---

## 4. Gemini Live API プロトコル仕様

### 4.1 音声入力フォーマット

```
realtimeInput.mediaChunks[].mimeType = "audio/pcm;rate=16000"
realtimeInput.mediaChunks[].data = Base64(PCM16 LE 16kHz Mono)
```

**入力チャンクサイズ**: 4096 サンプル = 256ms @ 16kHz（ScriptProcessorNode のバッファサイズ）

### 4.2 音声出力フォーマット

```
serverContent.modelTurn.parts[].inlineData.mimeType = "audio/pcm"
serverContent.modelTurn.parts[].inlineData.data = Base64(PCM16 LE 24kHz Mono)
```

### 4.3 レスポンスモダリティ制約

```
ネイティブ音声モデル (gemini-2.5-flash-native-audio-*):
  responseModalities: ['AUDIO']   ← AUDIO のみ許可
  responseModalities: ['TEXT']    ← ERROR
  responseModalities: ['AUDIO', 'TEXT'] ← ERROR (400)
```

> [!WARNING]
> ネイティブ音声モデルに `TEXT` を含めると `400: (AUDIO, TEXT) not supported by model` エラーになる。テキスト転写が必要な場合は `output_audio_transcription` を別途設定すること。

### 4.4 Function Calling プロトコル

**送信 (Gateway → Gemini)**:
```json
{
  "toolResponse": {
    "functionResponses": [
      { "id": "fc_xxx", "name": "search_product", "response": { ... } }
    ]
  }
}
```

> [!IMPORTANT]
> 複数の Function Call が同時に来た場合、**必ず全レスポンスを 1 つの `toolResponse` にまとめて送信する**。分けて送ると Gemini が各レスポンスに対して個別に応答を生成し、二重回答になる。

**重複排除ロジック**:
```typescript
const seen = new Set<string>();
for (const fc of functionCalls) {
  const key = fc.id ?? fc.name;
  if (seen.has(key)) continue; // skip duplicate
  seen.add(key);
  // ... process
}
```

---

## 5. 音声エンジン設計

### 5.1 マイク入力パイプライン

```
getUserMedia({ audio: { echoCancellation, noiseSuppression, autoGainControl } })
  │
  ▼ AudioContext (16kHz)
  │
  ├─ createMediaStreamSource()
  │     │
  │     ├─ createAnalyser() → リップシンク用（入力音量監視）
  │     │
  │     └─ createScriptProcessor(4096, 1, 1)
  │           │
  │           onaudioprocess:
  │             ・avatarIsSpeaking == true → SKIP (エコーガード)
  │             ・Float32 → PCM16 LE Base64 変換
  │             ・ws.send({ type: 'AUDIO_INPUT', pcm16Base64 })
  │
  ▼ AudioContext.destination (silence)
```

### 5.2 音声出力パイプライン (AudioWorklet + Ring Buffer)

```
AUDIO_DELTA { audio: base64 }
  │
  ├─ newTurnPending == true → workletNode.port.postMessage('clear')
  │                           newTurnPending = false
  │
  ├─ atob(base64) → Uint8Array
  ├─ DataView.getInt16(i*2, true) / 32768.0 → Float32Array
  └─ workletNode.port.postMessage({ type: 'samples', samples })

                            ↓ (postMessage → MessageEvent)

AudioWorklet スレッド (PCMStreamProcessor)
  ├─ Ring Buffer (Float32, 720,000 samples = 30s @ 24kHz)
  ├─ writePos, readPos, available でポインタ管理
  ├─ オーバーフロー保護: available < bufferLength の場合のみカウントアップ
  └─ process(): available > 0 → buf[readPos++ % len] を出力
                 available == 0 → 0 (silence) を出力

                            ↓ AudioNode接続

AudioWorkletNode → AnalyserNode (fftSize=256) → AudioContext.destination
                          │
                          └─ リップシンク: getByteTimeDomainData() → RMS → VRM aa モーフ
```

### 5.3 リングバッファ設計

| パラメータ | 値 | 理由 |
|:--|:--|:--|
| バッファサイズ | 30 秒 (720,000 samples) | 長い日本語応答でもオーバーフローしない |
| サンプルレート | 24,000 Hz | Gemini Live API 出力仕様 |
| チャンネル | 1 (Mono) | Gemini 出力はモノラル |
| データ型 | Float32 | Web Audio API 標準 |
| メモリ使用量 | ~2.8 MB | 展示 PC でも問題なし |

### 5.4 ギャップレス再生の実現

**旧実装（ブツブツ音の原因）**:
```
AudioBufferSourceNode.start(nextPlayTime)
source.onended = () => scheduleNextChunk()  ← onended 遅延でギャップ発生
```

**新実装（AudioWorklet Ring Buffer）**:
```
AudioWorklet の process() が 128 サンプル単位でオーディオスレッドから呼ばれる
→ リングバッファから連続読み出し
→ データが到着次第 postMessage で書き込み
→ ギャップゼロ
```

### 5.5 音声クリアのタイミング設計

| タイミング | 旧設計 | 新設計 | 理由 |
|:--|:--|:--|:--|
| INTERRUPTED 受信 | 即時クリア | **クリアしない** | エコー誤検知で音声が途切れるため |
| LISTENING 受信 | 即時クリア | **クリアしない** | 同上 |
| THINKING 受信 | なし | `newTurnPending = true` フラグ | 現在の音声を最後まで再生させる |
| 次の AUDIO_DELTA 受信 | なし | `newTurnPending` が true なら clear | 新ターンの音声開始時にのみクリア |

---

## 6. 状態管理設計

### 6.1 アバター状態遷移図

```
      ┌─────────────────────────────────────────────────────┐
      │                                                     │
      ▼                                                     │
   ┌──────┐  マイク入力開始  ┌───────────┐                  │
   │ IDLE │ ─────────────→  │ LISTENING │ (旧設計のみ)     │
   └──────┘                 └───────────┘                  │
      ▲                                                     │
      │ turnComplete                                        │
      │                                                     │
   ┌──────────┐  inputTranscript  ┌──────────┐             │
   │ SPEAKING │ ◄──────────────── │ THINKING │             │
   └──────────┘                  └──────────┘             │
      │                                 ▲                  │
      │ interrupted                     │ ユーザー発話検知  │
      ▼                                 │                  │
   ┌─────────────┐                      │                  │
   │ INTERRUPTED │ ────────────────────┘                  │
   └─────────────┘                                         │
      │                                                     │
      └─────────────────────────────────────────────────────┘
```

**各状態の意味**:

| 状態 | Gateway による遷移条件 | UI 表示 | マイク送信 |
|:--|:--|:--|:--|
| `IDLE` | `turnComplete` 受信後 | 待機中 | ✅ 許可 |
| `LISTENING` | （現在未使用） | 聴取中 | ✅ 許可 |
| `THINKING` | `inputTranscript` 受信 | 処理中 | ❌ 停止 |
| `SPEAKING` | `modelTurn.parts` 受信 | 発話中 | ❌ 停止 |
| `PRESENTING` | Operator Console から | 商品表示中 | ✅ 許可 |
| `GREETING` | Operator Console から | 挨拶中 | ✅ 許可 |
| `INTERRUPTED` | `interrupted` 受信 | 中断 | ✅ 許可 |

---

## 7. WebSocket メッセージプロトコル

### 7.1 Gateway → Client

| イベント | ペイロード | 発火条件 |
|:--|:--|:--|
| `INIT_STATE` | `{ state, logs, mediaUrl, products, faqs, runMode, model }` | 接続時（一度のみ） |
| `STATE_CHANGE` | `{ state, mediaUrl }` | `setState()` 呼び出し時 |
| `LOG_ENTRY` | `{ log: LogEntry }` | `addLog()` 呼び出し時 |
| `AUDIO_DELTA` | `{ audio: base64 }` | Gemini 音声チャンク受信時 |
| `TEXT_DELTA` | `{ text: string }` | テキスト蓄積更新時 |
| `UI_EVENT` | `{ event: { type, productId, mediaUrl } }` | Function Call 実行時 |

### 7.2 Client → Gateway

| イベント | ペイロード | 送信元 |
|:--|:--|:--|
| `AUDIO_INPUT` | `{ pcm16Base64, volume }` | Avatar Viewer（マイク） |
| `TEXT_INPUT` | `{ text }` | Operator Console |
| `MANUAL_STATE_CHANGE` | `{ state }` | Operator Console |
| `TRIGGER_INTERVENTION` | `{ message }` | Operator Console |
| `TRIGGER_MEDIA` | `{ productId, mediaUrl }` | Operator Console |

---

## 8. Function Calling 設計

### 8.1 ツール定義

```typescript
// search_product
{
  name: 'search_product',
  description: '商品仕様、機能、製品概要をローカル商品DBから高速検索する',
  parameters: {
    question: string,    // 必須: 検索キーワードまたは質問
    product_id?: string  // 任意: 製品ID
  }
}

// show_product_media
{
  name: 'show_product_media',
  description: '大型モニター画面に特定商品の画像やデモ動画を表示する',
  parameters: {
    product_id: string   // 必須
  }
}

// request_human_staff
{
  name: 'request_human_staff',
  description: '詳しい見積もりや技術対話のためにブース内の人間スタッフを呼び出す',
  parameters: {
    reason: string       // 必須: スタッフ対応が必要な理由
  }
}
```

### 8.2 実行フロー

```
Gemini → toolCall.functionCalls[{id, name, args}, ...]
  │
  ├─ ID/name で重複排除
  │
  ├─ 各ツール順次実行
  │    ├─ search_product      → DBService.searchProduct()
  │    │                          → ui_event(SHOW_MEDIA) 自動生成
  │    ├─ show_product_media  → DBService.getAllProducts().find()
  │    │                          → ui_event(SHOW_MEDIA)
  │    └─ request_human_staff → 固定レスポンス + ui_event(NOTIFY_STAFF)
  │
  └─ 全結果を 1 つの toolResponse に統合
       → Gemini に送信（ここで Gemini が最終応答を生成）
```

---

## 9. エコーフィードバック防止設計

### 9.1 問題のメカニズム

```
アバターが音声再生 (スピーカー)
  │
  └─ マイクがスピーカー音を拾う（ブラウザの echoCancellation が追いつかない場合）
       │
       └─ Gemini にエコー音声を送信
            │
            └─ Gemini が「ユーザーの発言」として処理
                 │
                 └─ 同じ内容の回答を再生成 → 二重回答
```

### 9.2 防止レイヤー

**レイヤー 1: ブラウザ側ガード**

```javascript
let avatarIsSpeaking = false;

// STATE_CHANGE受信時
avatarIsSpeaking = (newState === 'SPEAKING' || newState === 'THINKING');

// processor.onaudioprocess
if (!isRecording || avatarIsSpeaking) return; // マイク送信停止
```

**レイヤー 2: ゲートウェイ側ガード**

```typescript
public sendAudioChunk(pcm16Base64: string) {
  const state = this.stateManager.getState();
  if (state === 'SPEAKING' || state === 'THINKING') return; // 送信停止
  // ...
}
```

**2 層になっている理由**:  
- ブラウザ側: ネットワーク帯域の節約（無駄な WebSocket 送信を防ぐ）
- ゲートウェイ側: 複数クライアントが接続している場合の保険

---

## 10. データベース設計

### 10.1 商品テーブル (`gateway/data/products.json`)

```json
{
  "products": [
    {
      "product_id": "PRODUCT-AI-VISION",
      "name": "VisionAI Inspector Pro",
      "description": "...",
      "key_features": ["...", "..."],
      "specs": { "processing": "...", "accuracy": "..." },
      "keywords": ["画像検査", "AI", "外観検査"],
      "media_url": "https://example.com/product-image.jpg",
      "price_range": "お問い合わせください"
    }
  ]
}
```

### 10.2 FAQ テーブル (`gateway/data/faq.json`)

```json
{
  "faqs": [
    {
      "id": "FAQ-001",
      "question": "サポート体制はどうなっていますか？",
      "answer": "24時間365日の...",
      "keywords": ["サポート", "保守"]
    }
  ]
}
```

**検索ロジック**:  
クエリを小文字化し、`name`, `description`, `keywords`, `key_features`, `facts` の各フィールドに対して `includes()` で部分一致検索。ヒット数に応じて `confidence` スコアを計算。

---

## 11. Operator Console UI 設計

### 11.1 レイアウト構成

```
┌─────────────────────────────────────────────────────┐
│  ヘッダー: ゲートウェイ接続状態 / 動作モード        │
├─────────────────┬───────────────────────────────────┤
│ 左カラム (4)    │ 右カラム (8)                      │
│                 │                                   │
│ アバター状態    │ リアルタイム TRANSCRIPT ログ       │
│  モニター       │  ・user: 右寄せ (青)              │
│                 │  ・avatar: 左寄せ (緑)            │
│ 状態ボタン      │  ・system: 中央 (グレー)          │
│  (手動切替)     │                                   │
│                 ├───────────────────────────────────┤
│ スタッフ手動    │ テキスト送信フォーム               │
│  割り込み       │                                   │
│                 │                                   │
│ 展示モニター    │                                   │
│  商品切替       │                                   │
└─────────────────┴───────────────────────────────────┘
```

### 11.2 自動スクロール

ログが追加されるたびに `logsEndRef` を `scrollIntoView({ behavior: 'smooth' })` で末尾にスクロール。

---

## 12. 環境設定とデプロイ

### 12.1 環境変数 (`gateway/.env`)

```bash
GOOGLE_API_KEY=your_google_api_key_here   # Google AI Studio から取得
PORT=8080
GEMINI_MODEL=gemini-2.5-flash-native-audio-preview-12-2025
VOICE=Aoede
RUN_MODE=realtime   # または mock
```

### 12.2 起動手順

```bash
# 依存関係インストール
npm install

# TypeScript ビルド
npm run build
# → gateway/dist/ と operator-console/dist/ を生成

# Windows
.\run_win_demo.bat

# macOS / Linux
chmod +x run_mac_demo.sh && ./run_mac_demo.sh
```

### 12.3 アクセス URL

| URL | 内容 |
|:--|:--|
| `http://localhost:8080/app` | Avatar Viewer (マイク会話画面) |
| `http://localhost:3000` | Operator Console |
| `http://localhost:8080/health` | ヘルスチェック JSON |
| `ws://localhost:8080` | WebSocket エンドポイント |

### 12.4 必要スペック

| 項目 | 最小要件 | 推奨 |
|:--|:--|:--|
| OS | macOS / Windows 10+ | macOS (M1以上) |
| CPU | 4コア | Apple M4 |
| RAM | 8 GB | 32 GB |
| Node.js | 18.0+ | 22 LTS |
| ブラウザ | Chrome 89+ / Edge 89+ | Chrome 最新版 |
| ネット | ブロードバンド | 安定した有線 LAN |

---

## 13. 既知の制約と設計判断の背景

### 13.1 ネイティブ音声モデルの制約

`gemini-2.5-flash-native-audio-preview-12-2025` は `responseModalities: ['AUDIO']` のみ許可。テキスト転写は `inputTranscript` / `output_audio_transcription` フィールドで別途取得。

### 13.2 `echoCancellation` の限界

ブラウザの Web Audio AEC (Acoustic Echo Cancellation) は HTML `<audio>` 要素との併用を前提とする。AudioWorklet 経由の出力は AEC の参照信号に含まれない場合があり、2 層のソフトウェアガードで補完している。

### 13.3 ScriptProcessorNode の利用

マイク入力には非推奨の `ScriptProcessorNode` を使用している。`AudioWorkletNode` に移行することで、よりレイテンシが低くなるが、互換性とシンプルさのために現行実装を採用している。

### 13.4 MOCK モード

API キーが未設定・無効な場合、システムは自動的に MOCK モードに切り替わり、固定テキストでデモ動作する。展示前の動作確認に活用できる。

### 13.5 音声クリア戦略の変更経緯

| バージョン | 戦略 | 問題 |
|:--|:--|:--|
| v1 | `INTERRUPTED`/`LISTENING` で即時クリア | Gemini のエコー誤検知で音声が途中で切れる |
| v2 (現行) | `THINKING` 受信時にフラグセット → 次の AUDIO_DELTA 受信時にクリア | 現在の音声を最後まで再生し、新ターン開始時にのみクリア |
