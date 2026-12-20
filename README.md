# Slime RNG Desktop

Slime RNG by Miiso opens with a project launcher. Select **Miiso’s main project** or **@api test project** and choose **Connect and play**. Approve save access once in your browser. The desktop app opens the game automatically, and **Play** uses the saved connection on later launches. Each project keeps its own account and progress. **Play offline** uses a separate local profile.

The game runs from bundled assets. Slime RNG syncs the selected account’s save, including jellies, gems, slimes, XP and supported custom profile pictures. The desktop uses the Websim account picture when the save has no custom picture. Websim multiplayer and social features are available in the browser game.

On the first approval, the project imports the account’s owned save from Websim’s existing collection. Browser and desktop then share a versioned save in the project database. The app saves before returning to the launcher or closing when the network is available. If progress changed elsewhere, Settings offers **Load cloud save** and retains the displaced local save as a backup. The connected credential is encrypted when the operating system offers a secure keyring.

The [@api test fork](https://websim.com/@api/slime-rng) has separate progress. Miiso’s project needs the companion Websim patch before it can link production accounts. The launcher shows its current availability. The browser approval uses a short-lived device code restricted to the selected project’s save.

## Builds

Run `npm ci`, then `npm run stage-game`. Staging downloads pinned game assets and checks their hashes. Run `npm run dist -- --linux`, `npm run dist -- --win`, or `npm run dist -- --mac` on the corresponding build machine. A version tag builds and publishes all three platform packages. Preview packages are unsigned.
