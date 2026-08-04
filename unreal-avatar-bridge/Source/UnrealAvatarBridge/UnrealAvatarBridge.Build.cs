using UnrealBuildTool;

public class UnrealAvatarBridge : ModuleRules
{
	public UnrealAvatarBridge(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = ModuleRules.PCHUsageMode.UseExplicitOrSharedPCHs;
		
		PublicIncludePaths.AddRange(
			new string[] {
				// Add public include paths
			}
		);
				
		PrivateIncludePaths.AddRange(
			new string[] {
				// Add private include paths
			}
		);
			
		PublicDependencyModuleNames.AddRange(
			new string[]
			{
				"Core",
				"CoreUObject",
				"Engine",
				"InputCore",
				"WebSockets",
				"Json",
				"JsonUtilities",
				"AudioMixer"
			}
		);
			
		PrivateDependencyModuleNames.AddRange(
			new string[]
			{
				"Slate",
				"SlateCore"
			}
		);
	}
}
