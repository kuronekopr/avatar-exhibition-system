#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "AvatarWebSocketClient.h"
#include "PCM16AudioPlayer.h"
#include "AvatarControllerComponent.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnAvatarStateAndMediaUpdated, const FString&, State, const FString&, TextSubtitle, const FString&, MediaUrl);

/**
 * Main Controller Component for MetaHuman / UE5 3D Avatar connected to Gemini Live Gateway
 */
UCLASS(ClassGroup=(Custom), meta=(BlueprintSpawnableComponent))
class UNREALAVATARBRIDGE_API UAvatarControllerComponent : public UActorComponent
{
	GENERATED_BODY()

public:	
	UAvatarControllerComponent();

	virtual void BeginPlay() override;

	/** Initialize & Start Avatar Gateway Connection */
	UFUNCTION(BlueprintCallable, Category = "Avatar Bridge")
	void InitializeAvatarBridge(FString GatewayUrl = TEXT("ws://localhost:8080"));

	/** Current Avatar State ("IDLE", "THINKING", "SPEAKING", "INTERRUPTED") */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	FString CurrentState;

	/** Current Subtitle Text */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	FString CurrentSubtitle;

	/** Current Media Display URL */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	FString CurrentMediaUrl;

	/** Current Mouth Opening / Viseme Value for Morph Target (0.0 to 1.0) */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	float MouthOpenAmplitude;

	/** Reference to WebSocket Client */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	UAvatarWebSocketClient* WebSocketClient;

	/** Reference to Audio Player Component */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Bridge")
	UPCM16AudioPlayer* AudioPlayer;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Bridge|Events")
	FOnAvatarStateAndMediaUpdated OnAvatarStateAndMediaUpdated;

private:
	UFUNCTION()
	void HandleStateChanged(const FString& NewState);

	UFUNCTION()
	void HandleAudioReceived(const FString& Base64Audio);

	UFUNCTION()
	void HandleTextReceived(const FString& Text);

	UFUNCTION()
	void HandleUiEventReceived(const FString& EventType, const FString& MediaUrl);

	UFUNCTION()
	void HandleLipSyncAmplitudeUpdated(float Amplitude);
};
