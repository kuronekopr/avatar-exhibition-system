#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "Sound/SoundWaveProcedural.h"
#include "Components/AudioComponent.h"
#include "PCM16AudioPlayer.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnLipSyncAmplitudeUpdated, float, Amplitude);

/**
 * Procedural Audio Player for 24kHz PCM16 LE Audio Stream (Gemini Output) with LipSync Analysis
 */
UCLASS(ClassGroup=(Custom), meta=(BlueprintSpawnableComponent))
class UNREALAVATARBRIDGE_API UPCM16AudioPlayer : public UActorComponent
{
	GENERATED_BODY()

public:	
	UPCM16AudioPlayer();

	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

	/** Queue Base64 encoded PCM16 24kHz Mono LE audio chunk */
	UFUNCTION(BlueprintCallable, Category = "Avatar Audio")
	void QueueBase64AudioChunk(const FString& Base64Audio);

	/** Clear audio buffer (e.g. on INTERRUPTED or NEW_TURN) */
	UFUNCTION(BlueprintCallable, Category = "Avatar Audio")
	void ClearAudioBuffer();

	/** Current LipSync Amplitude (0.0 to 1.0) */
	UPROPERTY(BlueprintReadOnly, Category = "Avatar Audio")
	float CurrentLipSyncAmplitude;

	UPROPERTY(BlueprintAssignable, Category = "Avatar Audio|Events")
	FOnLipSyncAmplitudeUpdated OnLipSyncAmplitudeUpdated;

private:
	UPROPERTY()
	USoundWaveProcedural* ProceduralSoundWave;

	UPROPERTY()
	UAudioComponent* AudioComponent;

	TArray<int16> PCMBuffer;
	FCriticalSection BufferLock;
	
	void ProcessAudioForLipSync(const TArray<int16>& NewSamples);
	static TArray<uint8> Base64Decode(const FString& Source);
};
