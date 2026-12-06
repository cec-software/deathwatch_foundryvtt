# Installation and configuration

## Install and update in Foundry

Follow the [manifest installation steps](../README.md#installation). Once installed, go to **Setup → Game Systems** and select **Update** when a newer version is available.

### Switch a manually copied installation to GitHub updates

If your installed `Data/systems/deathwatch/system.json` has no `manifest` field, add the URL from the [README](../README.md#installation) or run the build-and-copy script once from updated source. Restart Foundry, then use **Update** once the release is available. Existing worlds continue to use the `deathwatch` system.

Download `deathwatch.zip` from the [latest GitHub Release](https://github.com/cec-software/deathwatch_foundryvtt/releases/latest). Extract its contents into `{FoundryData}/Data/systems/deathwatch/` so that `system.json` is directly inside that directory. The release ZIP includes the compiled compendiums.

## Build and Install from Source
1. Clone or download this repository
2. Install dependencies: `npm ci`
3. Build compendium packs: `npm run build:packs`
4. Copy the `src/` folder contents to `{FoundryData}/Data/systems/deathwatch/`
5. Restart Foundry VTT

**Note:** Steps 2-3 require [Node.js](https://nodejs.org/) v24+. The compendium packs must be compiled from source before the system can be used.

## Configuration

### Grid
- 3 meters per grid square (metric)

### Token Attributes
- **Primary bar**: Wounds
- **Secondary bar**: Fatigue

### Initiative Formula
```
1d10 + Agility Bonus + Initiative Bonus
```
