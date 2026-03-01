# SD Card Flashing Utility - Specification

## 1. Project Overview

A desktop utility for imaging SD cards to file and flashing images to SD cards. Target users: Raspberry Pi enthusiasts, embedded developers, hobbyists who frequently reinstall OS images.

**Tech Stack:** Electron (leverages existing electron-mail expertise)

## 2. Core Features

### 2.1 Disk Detection
- Auto-detect inserted SD cards / USB drives
- Show drive info: name, size, mount point, available space
- Refresh button to detect newly inserted drives
- Warning for drives that look like system drives

### 2.2 Read Mode (SD → Image)
- Select source drive
- Choose destination path (default: ~/Desktop)
- Choose image name
- Choose format: .img (raw) or .zip (compressed)
- Progress bar with speed and ETA
- Verify option after read completes

### 2.3 Write Mode (Image → SD)
- Select SD card target
- Choose source image file (.img, .iso, .zip)
- Warning confirmation dialog with drive info
- Progress bar with speed and ETA
- Verify option after write completes

### 2.4 Utilities
- List recent images
- Delete image files
- Open containing folder

## 3. UI/UX

- **Single Window:** Mode toggle at top (Read/Write)
- **Left Panel:** Drive/Image selector
- **Right Panel:** Progress and status
- **Dark mode** default (matches developer preference)
- Minimal, functional design

## 4. Technical Notes

### macOS
- Use `diskutil` for drive listing
- Use `dd` for reading/writing (with pv for progress)

### Windows
- Use WMI or drivelist package
- Use dd for Windows or DiskSharp

### Linux
- Use `lsblk` or libblkid
- Use `dd` with pv

## 5. Acceptance Criteria

- [ ] App launches and shows detected drives
- [ ] Can read SD card to .img file
- [ ] Can write .img file to SD card
- [ ] Progress bar shows accurate progress
- [ ] Handles errors gracefully (no disk, permission denied, etc.)
- [ ] Works on macOS (primary target)