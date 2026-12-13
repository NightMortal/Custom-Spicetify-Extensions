# Image Opener

Right-click menus for the pictures in Spotify: album art, artist pictures, artist gallery photos, and the now playing bar cover.

Version 2.1.1. Tested with Spicetify 2.46.7 and Spotify 1.3.13.

## Screenshots

### Album page
![Album page menu](screenshot.png)

### Track row
![Track row menu](screenshot_title.png)

### Artist page
![Artist page menu](screenshot_banner.png)

### Now playing view
![Now playing view menu](screenshot_now_playing.png)

## Features

- Album and track covers: open the full-size artwork (640px) or copy its URL.
- Artist page: open the artist profile picture (640px) or the banner image, or copy either URL. The banner entries show only when the page has a banner.
- Artist gallery: open a photo from the About picture or from the photo carousel (1000px), or copy its URL.
- Now playing bar: open the cover of the current track (640px) or copy its URL.

The menu opens at the pointer. Press Escape, scroll, or click outside to close it.

## Installation

### Spicetify Marketplace

1. Install [Spicetify](https://spicetify.app/)
2. Install [Spicetify Marketplace](https://github.com/spicetify/spicetify-marketplace)
3. Open Spotify and open Marketplace
4. Search for "Image Opener" and click Install

### Manual installation

1. Copy `Image_Opener.js` to your Spicetify extensions folder:
   - Windows: `%appdata%\spicetify\Extensions\`
   - Linux: `~/.config/spicetify/Extensions/`
   - MacOS: `~/.config/spicetify/Extensions/`

2. Run:
   ```
   spicetify config extensions Image_Opener.js
   spicetify apply
   ```

### One-line installation

MacOS and Linux:
```bash
curl -fsSL https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Image_Opener/install.sh | bash
```

Windows (PowerShell):
```powershell
iwr -useb https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Image_Opener/install.ps1 | iex
```

The scripts download the extension only when the file is missing, then enable it.

## Notes

- Some artist pages show only a banner. Right-click the banner on those pages.
- Spotify does not return the artist profile picture through its Web API. The extension reads it from the client's own GraphQL data.
- The extension needs `Spicetify.ContextMenu`, `Spicetify.Player`, and `Spicetify.Platform`.

## Author

NightMortal

## License

MIT
