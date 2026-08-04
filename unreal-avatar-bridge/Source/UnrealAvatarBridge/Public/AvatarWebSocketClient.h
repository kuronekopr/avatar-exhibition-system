#pragma once

#include "CoreMinimal.h"
#include "UObject/NoExportTypes.h"
#include "IWebSocket.h"
#include "AvatarWebSocketClient.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnAvatarStateChanged, const FString&, NewState);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnAudioDeltaReceived, const FString&, Base64Audio);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnTextDeltaReceived, const FString&, Text);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnUiEventReceived, const FString&, EventType, const FString&, MediaUrl);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnGatewayConnectionStatusChanged, bool, bIsConnected);

/**
 * Unreal Engine Native WebSocket Client for Gemini Live Gateway
 */
UCLASS(BlueprintType, Blueprintable)
class UNREALAVATARBRIDGE_API UAvatarWebSocketClient : public UObject
{
	GENERATED_BODY()

public:
	UAvatarWebSocketClient();

	/** Initialize & Connect to Node.js Gateway */
	UFUNCTION(BlueprintCallable, Category = "Avatar Bridge")
	void ConnectToGateway(FString GatewayUrl = TEXT("ws://localhost:8080"));

	/** Disconnect from Gateway */
	UFUNCTION(BlueprintCallable, Category = "Avatar Bridge")
	void Disconnect();

	/** Check connection status */
	UFUNCTION(BlueprintPure, Category = "Avatar Bridge")
	bool IsConnected() const { return bIsConnected; }

	/** Send PCM16 Microphone Audio (16kHz Mono LE) to Gateway */
	UFUNCTION(BlueprintCallable, Category = "Avatar Bridge")
	void SendAudioInputChunk(const FString& Base64PCM16Audio);

	/** Send Manual Text Message from UE5 UI */
	UFUNCTION(BlueprintCallable, Category = "Avatar Bridge")
	void SendTextMessage(const FString& Text);

public:
	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnAvatarStateChanged OnAvatarStateChanged;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnAudioDeltaReceived OnAudioDeltaReceived;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnTextDeltaReceived OnTextDeltaReceived;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnUiEventReceived OnUiEventReceived;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnGatewayConnectionStatusChanged OnConnectionStatusChanged;

private:
	void OnConnectedHandler();
	void OnConnectionErrorHandler(const FString& Error);
	void OnClosedHandler(int32 StatusCode, const FString& Reason, bool bWasClean);
	void OnMessageHandler(const FString& MessageString);

	TSharedPtr<IWebSocket> WebSocket;
	FString CurrentGatewayUrl;
	bool bIsConnected;
	FTimerHandle ReconnectTimerHandle;

	void ScheduleReconnect();
};
