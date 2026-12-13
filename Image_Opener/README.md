# Image Opener

> Access album art, artist photos, and more with right-click context menus

## Screenshots

### Album Art Context Menu
![Album Art Context Menu](screenshot.png)

### Artist Banner Context Menu
![Artist Banner Context Menu](screenshot_banner.png)

## Features

- Right-click on any album or track to open the full-size album artwork, or to copy its URL
- Right-click on the artist picture on an artist page to open the profile picture or the banner image, or to copy their URLs
- Right-click on the album art in the now playing bar to open it or to copy its URL

## Installation

### Spicetify Marketplace

1. Install [Spicetify](https://spicetify.app/)
2. Install [Spicetify Marketplace](https://github.com/spicetify/spicetify-marketplace)
3. Open Spotify and navigate to Marketplace
4. Search for "Image Opener" and click Install

### Manual Installation

1. Download `Image_Opener.js` to your Spicetify extensions folder:
   - Windows: `%appdata%\spicetify\Extensions\`
   - Linux: `~/.config/spicetify/Extensions/`
   - MacOS: `~/.config/spicetify/Extensions/`

2. Run:
   ```
   spicetify config extensions Image_Opener.js
   spicetify apply
   ```

### One-line Installation

For MacOS/Linux:
```bash
curl -fsSL https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Image_Opener/install.sh | bash
```

For Windows (PowerShell):
```powershell
iwr -useb https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Image_Opener/install.ps1 | iex
```

## Usage

Right-click on images or content you want to interact with:

- Album covers and track rows: open the full-resolution artwork, or copy its URL
- Artist page: right-click the artist picture to open the profile picture or the banner image
- Now playing bar: right-click the album art of the current track

The menu opens where the pointer is. Press Escape, scroll, or click somewhere else to close it.

Tested with Spicetify 2.46.7 and Spotify 1.3.13 (version 2.0.0).

## Author

Created by NightMortal

## License

MIT
