#include "AvatarControllerComponent.h"
#include "Engine/World.h"

UAvatarControllerComponent::UAvatarControllerComponent()
	: CurrentState(TEXT("IDLE"))
	, MouthOpenAmplitude(0.0f)
	, WebSocketClient(nullptr)
	, AudioPlayer(nullptr)
{
	PrimaryComponentTick.bCanEverTick = false;
}

void UAvatarControllerComponent::BeginPlay()
{
	Super::BeginPlay();

	// Auto find or create Audio Player Component on owner actor
	AActor* Owner = GetOwner();
	if (Owner)
	{
		AudioPlayer = Owner->FindComponentByClass<UPCM16AudioPlayer>();
		if (!AudioPlayer)
		{
			AudioPlayer = NewObject<UPCM16AudioPlayer>(Owner, TEXT("PCM16AudioPlayer"));
			AudioPlayer->RegisterComponent();
		}
	}
}

void UAvatarControllerComponent::InitializeAvatarBridge(FString GatewayUrl)
{
	if (!WebSocketClient)
	{
		WebSocketClient = NewObject<UAvatarWebSocketClient>(this);

		// Bind Gateway Events
		WebSocketClient->OnAvatarStateChanged.AddDynamic(this, &UAvatarControllerComponent::HandleStateChanged);
		WebSocketClient->OnAudioDeltaReceived.AddDynamic(this, &UAvatarControllerComponent::HandleAudioReceived);
		WebSocketClient->OnTextDeltaReceived.AddDynamic(this, &UAvatarControllerComponent::HandleTextReceived);
		WebSocketClient->OnUiEventReceived.AddDynamic(this, &UAvatarControllerComponent::HandleUiEventReceived);
	}

	if (AudioPlayer)
	{
		AudioPlayer->OnLipSyncAmplitudeUpdated.AddDynamic(this, &UAvatarControllerComponent::HandleLipSyncAmplitudeUpdated);
	}

	WebSocketClient->ConnectToGateway(GatewayUrl);
}

void UAvatarControllerComponent::HandleStateChanged(const FString& NewState)
{
	CurrentState = NewState;
	
	// Clear audio buffer when state changes to THINKING or INTERRUPTED
	if (NewState == TEXT("THINKING") || NewState == TEXT("INTERRUPTED"))
	{
		if (AudioPlayer)
		{
			AudioPlayer->ClearAudioBuffer();
		}
	}

	OnAvatarStateAndMediaUpdated.Broadcast(CurrentState, CurrentSubtitle, CurrentMediaUrl);
}

void UAvatarControllerComponent::HandleAudioReceived(const FString& Base64Audio)
{
	if (AudioPlayer)
	{
		AudioPlayer->QueueBase64AudioChunk(Base64Audio);
	}
}

void UAvatarControllerComponent::HandleTextReceived(const FString& Text)
{
	CurrentSubtitle = Text;
	OnAvatarStateAndMediaUpdated.Broadcast(CurrentState, CurrentSubtitle, CurrentMediaUrl);
}

void UAvatarControllerComponent::HandleUiEventReceived(const FString& EventType, const FString& MediaUrl)
{
	if (EventType == TEXT("SHOW_MEDIA"))
	{
		CurrentMediaUrl = MediaUrl;
		OnAvatarStateAndMediaUpdated.Broadcast(CurrentState, CurrentSubtitle, CurrentMediaUrl);
	}
}

void UAvatarControllerComponent::HandleLipSyncAmplitudeUpdated(float Amplitude)
{
	MouthOpenAmplitude = Amplitude;
}
