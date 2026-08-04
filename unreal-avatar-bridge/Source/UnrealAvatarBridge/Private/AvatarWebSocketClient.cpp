#include "AvatarWebSocketClient.h"
#include "WebSocketsModule.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "TimerManager.h"
#include "Engine/Engine.h"

UAvatarWebSocketClient::UAvatarWebSocketClient()
	: bIsConnected(false)
{
}

void UAvatarWebSocketClient::ConnectToGateway(FString GatewayUrl)
{
	CurrentGatewayUrl = GatewayUrl;

	if (WebSocket.IsValid() && WebSocket->IsConnected())
	{
		return;
	}

	if (!FWebSocketsModule::IsAvailable())
	{
		FWebSocketsModule::Get();
	}

	WebSocket = FWebSocketsModule::Get().CreateWebSocket(CurrentGatewayUrl);

	WebSocket->OnConnected().AddUObject(this, &UAvatarWebSocketClient::OnConnectedHandler);
	WebSocket->OnConnectionError().AddUObject(this, &UAvatarWebSocketClient::OnConnectionErrorHandler);
	WebSocket->OnClosed().AddUObject(this, &UAvatarWebSocketClient::OnClosedHandler);
	WebSocket->OnMessage().AddUObject(this, &UAvatarWebSocketClient::OnMessageHandler);

	UE_LOG(LogTemp, Log, TEXT("[UE5 Avatar Bridge] Connecting to Gateway: %s"), *CurrentGatewayUrl);
	WebSocket->Connect();
}

void UAvatarWebSocketClient::Disconnect()
{
	if (WebSocket.IsValid() && WebSocket->IsConnected())
	{
		WebSocket->Close();
	}
	bIsConnected = false;
}

void UAvatarWebSocketClient::OnConnectedHandler()
{
	bIsConnected = true;
	UE_LOG(LogTemp, Log, TEXT("[UE5 Avatar Bridge] Connected to Gemini Live Gateway!"));
	OnConnectionStatusChanged.Broadcast(true);
}

void UAvatarWebSocketClient::OnConnectionErrorHandler(const FString& Error)
{
	bIsConnected = false;
	UE_LOG(LogTemp, Warning, TEXT("[UE5 Avatar Bridge] Connection Error: %s"), *Error);
	OnConnectionStatusChanged.Broadcast(false);
	ScheduleReconnect();
}

void UAvatarWebSocketClient::OnClosedHandler(int32 StatusCode, const FString& Reason, bool bWasClean)
{
	bIsConnected = false;
	UE_LOG(LogTemp, Log, TEXT("[UE5 Avatar Bridge] Connection Closed: %s (Code: %d)"), *Reason, StatusCode);
	OnConnectionStatusChanged.Broadcast(false);
	ScheduleReconnect();
}

void UAvatarWebSocketClient::OnMessageHandler(const FString& MessageString)
{
	TSharedPtr<FJsonObject> JsonObject;
	TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(MessageString);

	if (FJsonSerializer::Deserialize(Reader, JsonObject) && JsonObject.IsValid())
	{
		FString MsgType;
		if (!JsonObject->TryGetStringField(TEXT("type"), MsgType))
		{
			return;
		}

		if (MsgType == TEXT("STATE_CHANGE"))
		{
			FString NewState;
			if (JsonObject->TryGetStringField(TEXT("state"), NewState))
			{
				OnAvatarStateChanged.Broadcast(NewState);
			}
		}
		else if (MsgType == TEXT("AUDIO_DELTA"))
		{
			FString AudioBase64;
			if (JsonObject->TryGetStringField(TEXT("audio"), AudioBase64))
			{
				OnAudioDeltaReceived.Broadcast(AudioBase64);
			}
		}
		else if (MsgType == TEXT("TEXT_DELTA"))
		{
			FString Text;
			if (JsonObject->TryGetStringField(TEXT("text"), Text))
			{
				OnTextDeltaReceived.Broadcast(Text);
			}
		}
		else if (MsgType == TEXT("UI_EVENT"))
		{
			const TSharedPtr<FJsonObject>* EventObj;
			if (JsonObject->TryGetObjectField(TEXT("event"), EventObj))
			{
				FString EventType, MediaUrl;
				(*EventObj)->TryGetStringField(TEXT("type"), EventType);
				(*EventObj)->TryGetStringField(TEXT("mediaUrl"), MediaUrl);
				OnUiEventReceived.Broadcast(EventType, MediaUrl);
			}
		}
	}
}

void UAvatarWebSocketClient::SendAudioInputChunk(const FString& Base64PCM16Audio)
{
	if (!WebSocket.IsValid() || !bIsConnected)
	{
		return;
	}

	TSharedPtr<FJsonObject> JsonObj = MakeShareable(new FJsonObject());
	JsonObj->SetStringField(TEXT("type"), TEXT("AUDIO_INPUT"));
	JsonObj->SetStringField(TEXT("pcm16Base64"), Base64PCM16Audio);

	FString OutputString;
	TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&OutputString);
	FJsonSerializer::Serialize(JsonObj.ToSharedRef(), Writer);

	WebSocket->Send(OutputString);
}

void UAvatarWebSocketClient::SendTextMessage(const FString& Text)
{
	if (!WebSocket.IsValid() || !bIsConnected)
	{
		return;
	}

	TSharedPtr<FJsonObject> JsonObj = MakeShareable(new FJsonObject());
	JsonObj->SetStringField(TEXT("type"), TEXT("TEXT_INPUT"));
	JsonObj->SetStringField(TEXT("text"), Text);

	FString OutputString;
	TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&OutputString);
	FJsonSerializer::Serialize(JsonObj.ToSharedRef(), Writer);

	WebSocket->Send(OutputString);
}

void UAvatarWebSocketClient::ScheduleReconnect()
{
	if (GEngine && GEngine->GetWorld())
	{
		UWorld* World = GEngine->GetWorld();
		World->GetTimerManager().SetTimer(ReconnectTimerHandle, [this]()
		{
			ConnectToGateway(CurrentGatewayUrl);
		}, 3.0f, false);
	}
}
