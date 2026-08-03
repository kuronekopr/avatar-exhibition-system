# Unreal Engine (UE4 / UE5) Avatar Bridge

本フォルダは、**Unreal Engine** で作成された3Dアバター（MetaHumanやカスタムアバター）を本システムの **Node.js Gateway (`ws://localhost:8080`)** および **Gemini Live API** とリアルタイム接続するための統合ガイドとサンプルコードです。

---

## 1. 接続仕様サマリー

Unreal Engine から Gateway サーバーへの接続プロトコルは非常にシンプルです。

- **Protocol**: WebSocket (`ws://localhost:8080`)
- **データ形式**: JSON (UTF-8) および Base64 PCM16 音声データ

---

## 2. 主要メッセージプロトコル

### 2.1 受信 (Gateway → Unreal Engine)

#### ① アバター状態更新 (`STATE_CHANGE`)
```json
{
  "type": "STATE_CHANGE",
  "state": "SPEAKING",  // IDLE | THINKING | SPEAKING | INTERRUPTED
  "mediaUrl": "https://example.com/product-image.jpg"
}
```
* **UE5側の処理**: Animation Blueprint (AnimBP) のステートマシン（待機/考え中/発話中）を切替。

#### ② 音声データストリーム (`AUDIO_DELTA`)
```json
{
  "type": "AUDIO_DELTA",
  "audio": "Base64EncodedPCM16AudioData..."
}
```
* **UE5側の処理**: Base64 を ByteArray に復号し、`USoundWaveProcedural` へバッファ追加して再生。同時に音量/Viseme解析で口パク（リップシンク）を駆動。

#### ③ 字幕データ (`TEXT_DELTA`)
```json
{
  "type": "TEXT_DELTA",
  "text": "VisionAI Inspector Proは、製造ラインの不良品を自動検知する..."
}
```
* **UE5側の処理**: UMG (UI Widget) のテキストブロックを更新。

---

### 2.2 送信 (Unreal Engine → Gateway)

#### ① マイク音声データ (`AUDIO_INPUT`)
```json
{
  "type": "AUDIO_INPUT",
  "pcm16Base64": "Base64EncodedMicAudio16kHzMono..."
}
```
* **UE5側の処理**: マイク（Voice Capture）から取得した 16kHz PCM16 音声を Base64 化して送信。

---

## 3. 推奨プラグイン & アプローチ

### 推奨プラグイン (無料 / 組み込み)
1. **WebSockets Plugin**: UE5 組み込み (`#include "WebSocketsModule.h"`) または Marketplace の Blueprint 向け WebSocket プラグイン。
2. **Audio Engine / Procedural SoundWave**: 24kHz PCM16 音声をリアルタイム再生。
3. **Meta Human / Live Link / OVRLipSync**: リップシンク用モーフターゲット駆動。

---

## 4. C++ サンプル実装例 (`WebSocketClient.cpp`)

```cpp
#include "WebSocketsModule.h"
#include "IWebSocket.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

void AAvatarWebSocketActor::ConnectToGateway()
{
    if (!FWebSocketsModule::IsAvailable())
    {
        FWebSocketsModule::Get();
    }

    WebSocket = FWebSocketsModule::Get().CreateWebSocket(TEXT("ws://localhost:8080"));

    WebSocket->OnConnected().AddLambda([this]()
    {
        UE_LOG(LogTemp, Log, TEXT("Connected to Gemini Live Gateway!"));
    });

    WebSocket->OnMessage().AddLambda([this](const FString& MessageString)
    {
        TSharedPtr<FJsonObject> JsonObject;
        TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(MessageString);

        if (FJsonSerializer::Deserialize(Reader, JsonObject) && JsonObject.IsValid())
        {
            FString MsgType = JsonObject->GetStringField(TEXT("type"));

            if (MsgType == TEXT("STATE_CHANGE"))
            {
                FString NewState = JsonObject->GetStringField(TEXT("state"));
                OnAvatarStateChanged(NewState); // Blueprint Event
            }
            else if (MsgType == TEXT("AUDIO_DELTA"))
            {
                FString AudioBase64 = JsonObject->GetStringField(TEXT("audio"));
                OnAudioChunkReceived(AudioBase64); // Decode PCM16 & Play Audio
            }
        }
    });

    WebSocket->Connect();
}
```

---

## 5. まとめ

* WebGL/Three.js (`unity-avatar-bridge/index.html`) の代わりに本 UE5 モジュールを使用することで、**75インチ大型ディスプレイに MetaHuman クオリティの高画質アバターを出力** できます。
* Node.js Gateway および Operator Console 側の変更は一切不要です。
