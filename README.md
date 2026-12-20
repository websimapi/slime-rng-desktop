# Slime RNG Desktop

Slime RNG by Miiso runs from bundled game files. The app opens directly into the game. In Settings, choose **Continue with Websim** for Miiso’s project or **Connect to @api test fork** for the test project.

The system browser uses the player’s Websim session to approve access to their Slime RNG save. A one-time code goes back to the app over loopback. The app proves it started the request and exchanges the code for a credential that can only access that account’s Slime RNG save in the selected project. When the operating system keyring is available, the app stores the credential there for subsequent launches. Websim’s public MCP OAuth tokens do not provide player save access.

On first approval, the project imports the player’s newest owned save from the existing Websim collection. Linked desktop and browser clients then use the same versioned save in the project database. The app keeps guest saves, production accounts, and test accounts in separate local browser profiles. A conflict prompts the player to load the cloud save and retains a local backup before replacing local progress.

The [test fork](https://websim.com/@api/slime-rng) has separate progress. Miiso’s project needs the companion Websim patch before it can link real player accounts. The desktop build supports local play and account save sync. Websim-hosted multiplayer, paid interactions, and social features require the browser version.

## Builds

Run `npm ci`, then `npm run stage-game`. The staging script downloads the pinned game assets and checks their hashes. Run `npm run dist -- --linux` on Linux, `npm run dist -- --win` on Windows, or `npm run dist -- --mac` on macOS. A version tag builds and publishes all three platform packages through GitHub Actions. Preview packages are unsigned.

The Websim patch adds the download button to Settings, adds the account sync client, and replaces the old local test server with a Websim-compatible project backend. Review the changes against the current project revision before adopting them.
