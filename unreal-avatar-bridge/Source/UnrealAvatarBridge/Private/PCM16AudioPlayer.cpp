#include "PCM16AudioPlayer.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/Base64.h"

UPCM16AudioPlayer::UPCM16AudioPlayer()
	: CurrentLipSyncAmplitude(0.0f)
	, ProceduralSoundWave(nullptr)
	, AudioComponent(nullptr)
{
	PrimaryComponentTick.bCanEverTick = true;
}

void UPCM16AudioPlayer::BeginPlay()
{
	Super::BeginPlay();

	// Create Procedural Sound Wave configured for Gemini Live output (24,000 Hz, Mono, PCM16)
	ProceduralSoundWave = NewObject<USoundWaveProcedural>(this);
	ProceduralSoundWave->SetSampleRate(24000);
	ProceduralSoundWave->NumChannels = 1;
	ProceduralSoundWave->Duration = INDEFINITELY_LOOPING_DURATION;
	ProceduralSoundWave->bLooping = false;
	ProceduralSoundWave->bProcedural = true;

	// Attach Audio Component
	AActor* Owner = GetOwner();
	if (Owner)
	{
		AudioComponent = UGameplayStatics::SpawnSoundAttached(
			ProceduralSoundWave,
			Owner->GetRootComponent(),
			NAME_None,
			FVector::ZeroVector,
			EAttachLocation::KeepRelativeOffset,
			false,
			1.0f,
			1.0f,
			0.0f,
			nullptr,
			nullptr,
			false
		);
	}
}

void UPCM16AudioPlayer::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	ClearAudioBuffer();
	Super::EndPlay(EndPlayReason);
}

void UPCM16AudioPlayer::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	// Decay LipSync amplitude smoothly when audio is finishing
	if (ProceduralSoundWave && ProceduralSoundWave->GetAvailableAudioByteCount() == 0)
	{
		CurrentLipSyncAmplitude = FMath::FInterpTo(CurrentLipSyncAmplitude, 0.0f, DeltaTime, 15.0f);
		OnLipSyncAmplitudeUpdated.Broadcast(CurrentLipSyncAmplitude);
	}
}

void UPCM16AudioPlayer::QueueBase64AudioChunk(const FString& Base64Audio)
{
	if (Base64Audio.IsEmpty() || !ProceduralSoundWave)
	{
		return;
	}

	TArray<uint8> DecodedBytes;
	if (!FBase64::Decode(Base64Audio, DecodedBytes) || DecodedBytes.Num() == 0)
	{
		return;
	}

	// Convert bytes to PCM16 (int16)
	int32 SampleCount = DecodedBytes.Num() / 2;
	TArray<int16> Samples;
	Samples.SetNumUninitialized(SampleCount);
	FMemory::Memcpy(Samples.GetData(), DecodedBytes.GetData(), DecodedBytes.Num());

	// Process LipSync RMS Analysis
	ProcessAudioForLipSync(Samples);

	// Queue Raw Bytes to Procedural SoundWave for playback
	ProceduralSoundWave->QueueAudio(DecodedBytes.GetData(), DecodedBytes.Num());

	if (AudioComponent && !AudioComponent->IsPlaying())
	{
		AudioComponent->Play();
	}
}

void UPCM16AudioPlayer::ClearAudioBuffer()
{
	if (ProceduralSoundWave)
	{
		ProceduralSoundWave->ResetAudio();
	}
	if (AudioComponent && AudioComponent->IsPlaying())
	{
		AudioComponent->Stop();
	}
	CurrentLipSyncAmplitude = 0.0f;
	OnLipSyncAmplitudeUpdated.Broadcast(0.0f);
}

void UPCM16AudioPlayer::ProcessAudioForLipSync(const TArray<int16>& NewSamples)
{
	if (NewSamples.Num() == 0)
	{
		return;
	}

	// Calculate Root Mean Square (RMS) for LipSync amplitude
	int64 SumSquares = 0;
	for (int16 Sample : NewSamples)
	{
		SumSquares += (int64)Sample * (int64)Sample;
	}

	float MeanSquare = (float)SumSquares / (float)NewSamples.Num();
	float RMS = FMath::Sqrt(MeanSquare) / 32768.0f; // Normalized 0.0 - 1.0

	// Scale and clamp for natural lip movement
	float TargetAmplitude = FMath::Clamp(RMS * 4.5f, 0.0f, 1.0f);
	CurrentLipSyncAmplitude = FMath::FInterpTo(CurrentLipSyncAmplitude, TargetAmplitude, 0.016f, 20.0f);

	OnLipSyncAmplitudeUpdated.Broadcast(CurrentLipSyncAmplitude);
}
