#include "UnrealAvatarBridgeModule.h"

#define LOCTEXT_NAMESPACE "FUnrealAvatarBridgeModule"

void FUnrealAvatarBridgeModule::StartupModule()
{
	UE_LOG(LogTemp, Log, TEXT("UnrealAvatarBridge Module Started. Ready for Gemini Live Gateway."));
}

void FUnrealAvatarBridgeModule::ShutdownModule()
{
	UE_LOG(LogTemp, Log, TEXT("UnrealAvatarBridge Module Shutdown."));
}

#undef LOCTEXT_NAMESPACE
	
IMPLEMENT_MODULE(FUnrealAvatarBridgeModule, UnrealAvatarBridge)
