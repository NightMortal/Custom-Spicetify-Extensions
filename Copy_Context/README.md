# Copy Context

Right-click menus that copy the name of a song, artist, album, playlist, show or episode to the clipboard.

Version 1.0.0. Tested with Spicetify 2.46.7 and Spotify 1.3.13.

## Screenshots

### Track row

![Track row menu](screenshot.png)

### Copy submenu

![Copy submenu](screenshot_submenu.png)

## Features

- Song row: copy the artist and song in one click as `Artist - Song`.
- Copy submenu on a song: song name, artists, album, artist and song, all details.
- Artist page: copy the artist name.
- Album page: copy the album name or the album artists.
- Playlist page: copy the playlist name.
- Episode and show: copy the name.
- Multi-select: copy the names of all selected items, one per line, or all details.
- All details: labelled lines for the song, artist, album and link. Album details also show the year.

The extension reads names from the Spotify client's own data. It does not change playback.

## Installation

### Spicetify Marketplace

1. Install [Spicetify](https://spicetify.app/)
2. Install [Spicetify Marketplace](https://github.com/spicetify/spicetify-marketplace)
3. Open Spotify and open Marketplace
4. Search for "Copy Context" and click Install

### Manual installation

1. Copy `Copy_Context.js` to your Spicetify extensions folder:
   - Windows: `%appdata%\spicetify\Extensions\`
   - Linux: `~/.config/spicetify/Extensions/`
   - MacOS: `~/.config/spicetify/Extensions/`

2. Run:
   ```
   spicetify config extensions Copy_Context.js
   spicetify apply
   ```

### One-line installation

MacOS and Linux:
```bash
curl -fsSL https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Copy_Context/install.sh | bash
```

Windows (PowerShell):
```powershell
iwr -useb https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Copy_Context/install.ps1 | iex
```

The scripts download the extension only when the file is missing, then enable it.

## Notes

- Names come from the client's GraphQL data and playlist data. An early empty playlist answer is retried.
- "All names" and "All details" appear when you select more than one item.
- Local files take their names from the file's URI.

## Author

NightMortal

## License

MIT
