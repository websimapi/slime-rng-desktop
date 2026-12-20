# Slime RNG Desktop

Desktop preview for [Miiso’s Slime RNG](https://websim.com/@Miiso/slime-rng). Use the project selector to open the [@api test fork](https://websim.com/@api/slime-rng) in a separate browser session. Each project uses its own Websim save data.

Continue with Websim requests account read permission in the system browser and receives the authorization code over loopback. The launcher exchanges the code using PKCE. Websim’s public OAuth token is for its MCP resource, and the project game uses its own Websim sign-in for cloud saves. A player may have to sign in again in the game window. The launcher does not keep the OAuth token or pass it to the game. A single sign-in with save sync requires Websim to make a project session exchange or player-save API available to desktop clients.

The app streams the original Websim game and requires an internet connection. The test fork uses separate data and is safe for test saves.

## Builds

Run `npm ci` then `npm start` to develop. A version tag starts the GitHub Actions builds for Windows, macOS and Linux and publishes the packages to Releases. Downloads in the Websim project are versioned. Update the version in `desktop-download.js` with each release. Current preview packages are unsigned.

To add the download button to the original project, apply the supplied Websim patch against the source revision you want to publish. It adds the button and chooser to `index.html` and introduces `desktop-download.js`.
