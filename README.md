# SD Card Flasher

A desktop utility for imaging SD cards to file and flashing images to SD cards.

## Features

- 🔍 Auto-detect inserted SD cards and USB drives
- 📖 **Read Mode**: Create .img backup of an SD card
- 💾 **Write Mode**: Flash an .img file to an SD card
- 📊 Progress tracking with speed and ETA
- ⚠️ Warning dialogs to prevent accidental data loss

## Requirements

- macOS, Linux, or Windows
- Node.js 18+
- dd command (available by default on macOS/Linux)

## Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build (after electron-builder setup)
npm run build
```

## Usage

1. Insert an SD card or USB drive
2. Select mode (Read or Write)
3. Choose source/destination
4. Click Start

⚠️ **Warning**: Writing to a drive will erase all data on it. Make sure to select the correct drive!

## Tech Stack

- Electron
- Vanilla JavaScript (renderer)
- drivelist (drive detection)
- electron-log (logging)
