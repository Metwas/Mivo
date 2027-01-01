<p align="center">
  <img src="docs/banner.png" alt="Mivo showing a photo library in a grid, with a song playing in the player bar at the bottom">
</p>

<p align="center">
  <a href="https://github.com/Metwas/Mivo/releases/latest"><img src="https://img.shields.io/github/v/release/Metwas/Mivo?color=c9f24a&label=release" alt="Latest release"></a>
  <a href="https://github.com/Metwas/Mivo/actions/workflows/release.yml"><img src="https://github.com/Metwas/Mivo/actions/workflows/release.yml/badge.svg" alt="Release build status"></a>
  <img src="https://img.shields.io/badge/platform-Linux%20%7C%20Windows-555" alt="Platform: Linux and Windows">
</p>

Mivo keeps your photos, videos and music in one private library on your own computer. Browse it at your desk, or switch to big screen mode and use it from the sofa with a gamepad.

**[Install](#install)** · **[Big screen](#big-screen)** · **[Themes](#themes)** · **[Shortcuts](#keyboard-shortcuts)** · **[Updates](#updates)** · **[Help](#troubleshooting)**

## Features

- **Photos and videos together.** Grid or list view, search, sorting and favourites.
- **Collections.** Group anything into collections, and lock private ones with a passcode.
- **Music.** Import your tracks, build a queue, shuffle and repeat, and control playback with your keyboard's media keys.
- **Visualizer.** A full-screen, music-reactive light show for whatever is playing.
- **Internet radio.** Over 20 stations, from lo-fi and ambient to rock and country.
- **Movies and series.** Give films artwork and descriptions, group episodes into seasons, and let the next episode play on its own.
- **Big screen mode.** A full-screen, TV-friendly layout that works with a gamepad.
- **Photo editing.** Arrange, rotate and layer photos on a canvas, then save a copy.
- **Convert and compress.** Save photos as PNG, JPEG, WebP, AVIF or JXL, and videos as MP4 or WebM.
- **Calendar.** Month, week, day and agenda views, with repeating events.
- **Six themes** and any accent colour you like.
- **Updates itself** from GitHub releases, when you say so.

## Install

Downloads are for 64-bit (x86_64) computers.

### Linux (AppImage)

```sh
curl -LO https://github.com/Metwas/Mivo/releases/latest/download/Mivo-x86_64.AppImage
chmod +x Mivo-x86_64.AppImage
./Mivo-x86_64.AppImage
```

Keep the AppImage in a folder you can write to, such as `~/Applications`, so Mivo can update it.

### Windows

Download **[Mivo-Setup-x86_64.exe](https://github.com/Metwas/Mivo/releases/latest/download/Mivo-Setup-x86_64.exe)** and run it. Mivo appears in the Start menu.

### Video conversion (recommended)

Some videos, such as phone and screen recordings, need converting before the app can play them. Mivo does this in the background with [ffmpeg](https://ffmpeg.org), which you install separately:

| System | Command |
|---|---|
| Ubuntu, Debian, Zorin | `sudo apt install ffmpeg` |
| Fedora, Nobara | `sudo dnf install ffmpeg` |
| Arch | `sudo pacman -S ffmpeg` |
| Windows | `winget install ffmpeg` |

Without ffmpeg, everything else still works, but those videos show **Can't convert**.

## Getting started

1. Open Mivo and create an account. Your account and library live on this computer.
2. Click **Import**, or drag files onto the window. Each page takes what belongs there: photos on **Photographs**, videos on **Videos**, tracks on **Music**.
3. Click anything to open it. Photos open in the viewer, videos in the player, and tracks in the player bar at the bottom.

Videos that need converting show their progress on the tile, for example **Converting 42%**, and a message tells you when they're ready to play.

### Using the viewer

| Key | Action |
|---|---|
| `←` `→` | Previous or next item |
| `+` `-` `0` | Zoom in, zoom out, back to fit |
| `F` | Favourite |
| `I` | Details |
| `E` | Edit the photo on a canvas |
| `C` | Convert or compress a copy |
| `R` | Rename |
| `D` | Download |
| `H` | Hide the controls |
| `Esc` | Close |

You can also zoom with the mouse wheel or a pinch, and drag to move around a zoomed photo.

## Big screen

<p align="center">
  <img src="docs/bigscreen.png" alt="Mivo in big screen mode: a row of recently added photos, category buttons, and a grid of photos below">
</p>

Big screen mode turns Mivo into a full-screen, TV-style app with larger media and simple menus. Open it with the big screen button in the window controls at the top right. To always start in it, turn on **Start in big screen** in **Settings → Big screen**, or launch Mivo with `--bigscreen`.

It works with a keyboard, a mouse or a gamepad:

| Gamepad | Keyboard | Action |
|---|---|---|
| D-pad or left stick | Arrow keys | Move around |
| **A** | `Enter` | Select, play or pause |
| **B** | `Esc` | Back |
| **X** | `U` | Upload files for the page you're on |
| **Y** | `F` | Favourite, in the photo viewer |
| **Shoulders and triggers** | `+` `-` | Zoom a photo |
| **Start** | | Open the menu |

Photos, movies and series open full screen. When an episode ends, the next one starts after a short countdown, or you can choose **Watch credits** to stay.

## Themes

<p align="center">
  <img src="docs/themes.png" alt="The same Mivo window in six slices: Light, OLED, Dim, Blue, Green and Neon">
</p>

Choose a theme and an accent colour in **Settings → Appearance**. The accent colours titles, buttons and the visualizer.

| Theme | Look |
|---|---|
| **OLED** | True black, so OLED pixels switch off. The default |
| **Dim** | Soft black |
| **Light** | Paper white |
| **Blue** | Midnight blue |
| **Green** | Forest green |
| **Neon** | Full synthwave |

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `/` or `Ctrl+K` | Search the library |
| `F11` | Full screen |
| `Space` | Play or pause, in the visualizer |
| `←` `→` | Previous or next track, in the visualizer |
| `↑` `↓` | Volume, in the visualizer |
| Media keys | Play, pause and skip tracks |
| `Esc` | Close the current view |

## Updates

Each time Mivo starts, it checks GitHub for a new release and asks before downloading anything. **Not now** hides the question until the next start. You can also choose **Check for updates** in **Settings → Updates**.

The download is checked against its published checksum, and installed when you restart Mivo. Your library, account and settings are kept, and files left over from the old version are removed.

Updates work for the AppImage and for the Windows installer. An AppImage also updates when it has been unpacked with `--appimage-extract`, as some AppImage installers do. Either way it has to be in a folder you can write to.

## Your data

Everything stays on your computer:

| System | Location |
|---|---|
| Linux | `~/.local/share/mivo` |
| Windows | `%LOCALAPPDATA%\mivo` |

This folder holds your library, your media files and your settings. Back it up to keep your library safe, or delete it to start again. Mivo connects to the internet only to check for updates and to play radio stations.

To use a Mivo server elsewhere, such as on another computer in your home, open **Settings → Media server** and enter its address, or let Mivo find one on this computer.

## Troubleshooting

- **A video won't play, or shows Can't convert:** install ffmpeg ([see above](#video-conversion-recommended)) and restart Mivo. It retries the conversion each time it starts.
- **The AppImage won't update, or Settings has no Updates category:** move it to a folder you own, such as `~/Applications`, and start it from there. Copies from before Mivo 1.0.1 don't update when unpacked; install 1.0.1 or later once by hand.
- **The AppImage won't start:** run it from a terminal to see the error, and please [open an issue](https://github.com/Metwas/Mivo/issues) with it.
- **A gamepad does nothing in big screen:** press any button once while the Mivo window is focused, so it can detect the gamepad.

## Building from source

See [docs/development.md](docs/development.md) for running Mivo from source, hosting it on a server, and publishing releases. Platform build details are in [docs/desktop.md](docs/desktop.md).

---

The screenshots show the real app with a demo library. The photos are from [Unsplash](https://unsplash.com) via [Picsum](https://picsum.photos).
