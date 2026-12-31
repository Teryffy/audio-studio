<div align="center">

<img src="src/assets/brand.svg" alt="Pulse+ Logo" width="84" height="84" />

# Pulse+

**Real-time Web Audio API + AudioWorklet DSP Studio & Native AirPods Pro 3 Control for Chromium Browsers**

[![Русская версия](https://img.shields.io/badge/🇷🇺_Русская_версия-README.ru.md-0a84ff?style=for-the-badge)](README.ru.md)

![Version](https://img.shields.io/badge/Version-2.3.0-30d158?style=flat-square)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-0a84ff?style=flat-square)
![Web Audio API](https://img.shields.io/badge/DSP-Web_Audio_%2B_AudioWorklet-6366f1?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0_Strict-3178c6?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logoColor=000)
![Native Messaging](https://img.shields.io/badge/AirPods_Pro_3-Native_Messaging-000000?style=flat-square)
![Languages](https://img.shields.io/badge/UI-English_%2B_Русский-8b5cf6?style=flat-square)

</div>

---

**Pulse+** is a production-grade, real-time browser DSP workstation for **Brave, Google Chrome, Edge, Opera, and Vivaldi** — inspired by _Equalizer APO_, _Peace_, _SteelSeries Sonar_, and _Logic Pro_, crafted with a clean **macOS Tahoe (Liquid Glass)** aesthetic.

Audio is captured via `chrome.tabCapture` + Offscreen Document, so processing works on **any website**, including CORS- and DRM-protected streaming services (**YouTube, Spotify, SoundCloud, Twitch, Netflix, Kick**). Hardware noise control for **AirPods Pro 3** is handled via a secure **Native Messaging host** (`com.audiostudio.airpods`).

> **UI Language:** English by default; switch to Russian (`EN | RU`) anytime in the top bar of the full Studio page.

## Table of Contents

- [DSP Modules & Features](#dsp-modules--features)
- [Quick Popup Panel](#quick-popup-panel)
- [AirPods Pro 3 Hardware Control (macOS & Windows)](#airpods-pro-3-hardware-control-macos--windows)
  - [macOS Setup (Brave / Chrome)](#macos-setup-brave--chrome)
  - [Windows Setup (Brave / Chrome)](#windows-setup-brave--chrome)
  - [Uninstalling the Native Host](#uninstalling-the-native-host)
  - [Manual Verification Checklist](#manual-verification-checklist)
- [Signal Flow](#signal-flow)
- [Compatibility with "Ears: Bass Boost, EQ Any Audio!"](#compatibility-with-ears-bass-boost-eq-any-audio)
- [Installation & Build](#installation--build)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Project Architecture](#project-architecture)
- [Development Scripts](#development-scripts)
- [Manifest V3, Web Audio & CLI Limitations](#manifest-v3-web-audio--cli-limitations)

---

## DSP Modules & Features

| Module                                    | Capabilities                                                                                                                                                                                                                                                                                                                       |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Parametric Equalizer (up to 32 bands)** | 8 filter types: `Low Shelf`, `High Shelf`, `Bell`, `Notch`, `Low Pass`, `High Pass`, `Band Pass`, `Peaking`. Interactive 60 FPS canvas with exact RBJ biquad math, drag nodes (`Hz` / `dB`), scroll wheel for `Q`, double-click to add, right-click to delete, per-band `Solo` and `Bypass`.                                       |
| **Dynamics Compressor**                   | `Threshold`, `Ratio`, `Attack`, `Release`, `Knee`, `Makeup Gain`, parallel **`Dry / Wet`** blend, and live transfer curve. 6 presets: **Streaming, Music, Movies, Voice, Night, Gaming**.                                                                                                                                          |
| **Brickwall Limiter**                     | True **5 ms Lookahead Brickwall Limiter** inside `AudioWorkletProcessor` with adjustable `Ceiling` (`-6 .. -0.1 dBFS`) and `Release` — prevents digital clipping even under extreme Bass Boost.                                                                                                                                    |
| **Bass Processor**                        | Dedicated low-end shaping: **Bass** (`92 Hz`), **Sub Bass** (`46 Hz`), **Warmth** (analog-style low-band harmonic saturation in AudioWorklet), and **Punch** (`150 Hz`).                                                                                                                                                           |
| **Voice Enhancer**                        | **Voice Presence**, **Dialogue Boost**, **Noise Reduction** (soft downward expander in AudioWorklet), **Air** (`11 kHz`), and **Clarity**.                                                                                                                                                                                         |
| **Stereo Width (Mid / Side)**             | **Mono**, **Normal**, **Wide**, **Ultra Wide** + smooth `0–200%` slider in AudioWorklet while keeping sub-bass mono-coherent (`< 140 Hz`).                                                                                                                                                                                         |
| **Loudness Normalization**                | Real-time automatic leveling toward your target **LUFS** (`-24 .. -9 LUFS`).                                                                                                                                                                                                                                                       |
| **Headphone AutoEQ (Harman Target)**      | Built-in parametric correction profiles for 12 popular headphones (**AirPods Pro 2 / 1 / 3 / 4 / Max, EarPods, Sony WH-1000XM5/XM4, Sennheiser HD 650, Beyerdynamic DT 770/990, HyperX Cloud II, ATH-M50x**) applied as a separate layer beneath your EQ.                                                                          |
| **Virtual 3D Spatial Audio (HRTF)**       | Out-of-head speaker soundstage using `PannerNode (HRTF)` virtual front speakers + rear surround channels (`L − R` at `±115°`) + Bauer binaural crossfeed (ITD + head-shadow low-pass). 4 modes (**Monitors, Cinema 5.1, Gaming 3D, Crossfeed**) with `Depth`, `Speaker Angle (±15°–90°)`, `Distance (0.6–3.0 m)`, and `Crossfeed`. |
| **3D Space (Convolver Reverb)**           | 5 acoustic spaces (**Room, Studio, Plate, Hall, Concert**) + studio wet-path filters: **Low-Cut** (`20–1000 Hz`, trims bass mud from the tail), **High-Cut / Damping** (`1.5–20 kHz`), **Pre-Delay** (`0–120 ms`), **Decay** (`0.3–5.0 s`), and **Wet** (`0–100%`).                                                                |
| **AirPods Pro 3 (Native Control)**        | Real hardware noise control (**Off / Transparency / Adaptive / Noise Cancellation**) and **Conversation Awareness** via Native Messaging host (`com.audiostudio.airpods`) using `pods-control` (macOS) and `librepods-ctl` (Windows).                                                                                              |
| **Tab Mixer (0–300%)**                    | View all audible tabs in the Popup with independent `0–300%` gain sliders, Mute toggle, and instant tab switching.                                                                                                                                                                                                                 |
| **A/B Compare & L/R Balance**             | Instant A/B slot switching (`A→B` copy) plus precise stereo panning (`StereoPannerNode`).                                                                                                                                                                                                                                          |
| **Pitch & Tempo + Lip-Sync Delay**        | Real-time granular pitch shifting (`-12 .. +12` semitones in AudioWorklet), playback speed (`0.5×–2.0×`), and `0–500 ms` lip-sync audio delay for Bluetooth / streams.                                                                                                                                                             |
| **Scheduled Night Mode & REC**            | Automatically enables **Night Mode + Limiter** overnight (`chrome.alarms`) and records post-DSP processed tab audio to `.webm` (Opus 192 kbps) in one click.                                                                                                                                                                       |
| **60 FPS Visualizers**                    | Real-time **FFT Spectrum Analyzer**, **Oscilloscope**, stereo peak meters `OUT L / R`, `Gain Reduction`, and `LUFS` readout.                                                                                                                                                                                                       |

---

## Quick Popup Panel

Clicking the **Pulse+** toolbar icon gives instant access without opening a new tab:

- **Interactive Mini-EQ + Live FFT:** renders the combined curve of **all bands (up to 32)** with **3–5 directly draggable nodes** (double-click resets to `0 dB`).
- **Quick Presets & A/B Compare:** `Hot`, `Stable`, `Flat`, `Bass`, `Vocal`, all custom / Ears presets, and AutoEQ headphone profiles.
- **Tab Mixer, Compressor (5 expandable presets), Stereo Width, Bass Boost, Voice Clarity, Limiter.**
- **Expandable FX rack:** Virtual 3D Spatial Audio (HRTF), Convolver Reverb (`Wet`, `Low-Cut`, `High-Cut`, `Pre-Delay`, `Decay`), Pitch/Tempo, Audio Delay, and L/R Balance.
- **Collapsible AirPods Pro 3 card** positioned cleanly above Save / Export / Import (neutral styling when not configured so users without AirPods never see red warnings).

---

## AirPods Pro 3 Hardware Control (macOS & Windows)

Architecture:

```text
Popup (React) → Service Worker → chrome.runtime.sendNativeMessage('com.audiostudio.airpods')
  → Node.js Native Host (4-byte UInt32LE + UTF-8 JSON, execFile with absolute paths & strict allowlist)
  → CLI (macOS: pods-control | Windows: librepods-ctl.exe)
```

The extension does **not** use Web Bluetooth, does **not** write custom Bluetooth/AAP drivers, and never modifies Secure Boot or system driver settings.

### macOS Setup (Brave / Chrome)

1. Install `pods-control` (requires Xcode Command Line Tools: `xcode-select --install`):
   ```bash
   brew install raulgg/tap/pods-control
   ```
2. Load the built `dist/` folder in Brave (`brave://extensions`) or Chrome (`chrome://extensions`) and copy the **32-character Extension ID** (also copyable directly inside the AirPods card in the Popup).
3. Run the macOS host installer (installs an executable launcher pinned to your absolute `node` binary plus manifests for **Brave** and **Chrome**):
   ```bash
   cd native-host/scripts
   ./install-macos.sh --extension-id <YOUR_32_CHAR_EXTENSION_ID>
   ```
   - To install for only one browser: add `--browser brave` or `--browser chrome`.
   - Manifest locations:
     - Brave: `~/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts/com.audiostudio.airpods.json`
     - Chrome: `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.audiostudio.airpods.json`
4. Connect your AirPods Pro 3 over Bluetooth (for **Conversation Awareness**, select AirPods as your macOS audio output device).

### Windows Setup (Brave / Chrome)

1. Install and launch **LibrePods for Windows** from [`github.com/raab-ing/librepods-windows`](https://github.com/raab-ing/librepods-windows) (the app must stay running in the system tray; `%LOCALAPPDATA%\LibrePods\librepods-ctl.exe` is installed alongside it).
   - _KMDF driver and Secure Boot setup are managed separately by the user per LibrePods' own documentation — our scripts never modify drivers or Secure Boot._
2. Load `dist/` in Brave (`brave://extensions`) or Chrome (`chrome://extensions`) and copy the **32-character Extension ID**.
3. In PowerShell (no Administrator privileges required — writes only to `HKCU`):
   ```powershell
   cd native-host\scripts
   powershell -ExecutionPolicy Bypass -File .\install-windows.ps1 -ExtensionId <YOUR_32_CHAR_EXTENSION_ID>
   ```
   - Single browser option: `-Browser brave` or `-Browser chrome`.
   - Custom CLI path option: `-CliPath "C:\Path\To\librepods-ctl.exe"`.
   - Creates a `.bat` wrapper and BOM-less UTF-8 manifest in `%LOCALAPPDATA%\PulsePlus\AirPodsHost\` and registers:
     - Brave: `HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\com.audiostudio.airpods`
     - Chrome: `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.audiostudio.airpods`

> **Windows (`librepods-ctl`) Limitation:** Based on `raab-ing/librepods-windows` source (`windows/shared/librepods-ctl.cpp` & `windows/main.cpp`), `librepods-ctl.exe` is strictly one-way (writes a command to `librepods_server` and closes without reading a reply) and does not expose a public Conversation Awareness command (only `noise:off`, `noise:transparency`, `noise:adaptive`, `noise:anc`). On Windows, Pulse+ honestly leaves active status unread (never faking active buttons) and keeps Conversation Awareness disabled.

### Uninstalling the Native Host

- **macOS:**
  ```bash
  ./native-host/scripts/uninstall-macos.sh
  ```
- **Windows (PowerShell):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\native-host\scripts\uninstall-windows.ps1
  ```

### Manual Verification Checklist

1. **Without native host:** open Popup → expand AirPods card → displays **No host**, extension ID with Copy button, all controls disabled.
2. **Host installed, CLI missing:** displays **No CLI** with install command.
3. **Host + CLI installed, AirPods disconnected (macOS):** displays **Disconnected**, controls disabled.
4. **AirPods Pro 3 connected (macOS):** displays real device name, highlights live listening mode and Conversation Awareness state; switches between Noise Cancellation / Transparency / Adaptive / Off and reads back live state after each click; disables Off if disallowed in macOS settings.
5. **Windows + LibrePods running:** clicking any noise mode switches it on the AirPods; Conversation Awareness stays disabled; closing LibrePods shows an informative "LibrePods off" message.

---

## Signal Flow

```mermaid
flowchart LR
  SRC["Tab Audio Stream\n(chrome.tabCapture)"] --> PRE["Preamp Gain"]
  SRC -. "Click-free Bypass" .-> SUM["Master Sum"]
  PRE --> AUTOEQ["AutoEQ Headphone Correction"]
  AUTOEQ --> VOICE["Voice Enhancer\nHPF · Dialogue · Presence · Clarity · Air"]
  VOICE --> BASS["Bass Processor\nSub · Bass · Punch"]
  BASS --> EQ["Parametric EQ\n1..32 Biquad Filters"]
  EQ --> COMP["Parallel Compressor\nDynamics + Makeup + Dry/Wet"]
  COMP --> SPATIAL["Virtual 3D Spatial Audio\nHRTF Speakers + Rear Surround + Crossfeed"]
  SPATIAL --> AW["AudioWorkletProcessor\nNR · Pitch Shifter · Warmth · M/S Stereo · Loudness · 5ms Brickwall Limiter"]
  AW --> REV["3D Reverb\nPre-Delay → Low-Cut HPF → High-Cut LPF → Convolver"]
  REV --> DLY["Lip-Sync Delay + L/R Balance + Output + Tab Volume (0–300%)"]
  DLY --> SUM
  SUM --> ANA["AnalyserNode\n60 FPS FFT + Oscilloscope"]
  SUM --> REC["MediaRecorder (REC .webm)"]
  SUM --> DEST["AudioContext.destination"]
```

---

## Compatibility with "Ears: Bass Boost, EQ Any Audio!"

- **Direct Import:** use **Import** in the Popup or **Presets, Ears, Sites & Backup → Import (Studio / Ears)**. Automatically detects single Ears presets, arrays, and multi-preset dictionaries (`{ frequencies, gains, qs }`) without losing parameters.
- **Reverse Export:** click **Export Ears** to export back to native Ears JSON format.

---

## Installation & Build

### Prerequisites

- **Node.js >= 20.19** and **npm**
- Any Chromium browser **v123+**: Brave, Chrome, Edge, Opera, Vivaldi

### Build & Load Unpacked

```bash
git clone https://github.com/Teryffy/audio-studio.git
cd audio-studio
npm install
npm test
npm run build
```

1. Open `brave://extensions` (or `chrome://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.

---

## Keyboard Shortcuts

| Action                                 | Default Shortcut                            |
| :------------------------------------- | :------------------------------------------ |
| Toggle DSP (Bypass) on the current tab | `Alt + Shift + E`                           |
| Next preset                            | `Alt + Shift + .`                           |
| Previous preset                        | `Alt + Shift + ,`                           |
| Undo / Redo in Full Studio             | `Ctrl / Cmd + Z` · `Ctrl / Cmd + Shift + Z` |

---

## Project Architecture

```text
native-host/
  src/                         # Node.js Native Messaging host (4-byte framing, allowlist, macOS & Windows adapters)
  scripts/                     # install/uninstall scripts for macOS & Windows (Brave & Chrome)
  tests/host.test.mjs          # Automated tests with fake pods-control & librepods-ctl.exe CLIs
public/
  manifest.json                # Manifest V3 (tabCapture, offscreen, nativeMessaging, commands)
  worklets/dsp-processor.js    # AudioWorkletProcessor (Limiter, M/S Stereo, Warmth, Loudness, NR, Pitch)
src/
  audio-engine/                # AudioStudioGraph, SpatialAudioStage (HRTF + Crossfeed), Reverb IR
  background/                  # MV3 Service Worker, tabCapture, airpodsNative, Tab Mixer, Night Schedule, REC
  components/                  # EqCanvas, PopupEqCanvas, VisualizerCanvas, AirPodsCard, SpaceAndToolsPanel, ...
  dsp/                         # Types, RBJ biquad math, AutoEQ, factory presets, Ears compat
  hooks/                       # useAudioStudio, useAirPods, useUndoRedo
  offscreen/                   # Offscreen Document Web Audio host & 60 FPS meter port
  options/                     # Full-screen Pulse+ Studio (with EN/RU switcher)
  popup/                       # Liquid Glass Popup
  services/                    # messages, airpodsTypes, siteMatcher
  storage/                     # chrome.storage.sync + local fallback + full JSON backup
  utils/                       # i18n (EN/RU), logarithmic frequency & dB math
```

---

## Development Scripts

```bash
npm test              # Run Native Messaging host tests with fake CLIs (node --test)
npm run build         # TypeScript check + build pages, background, and content to dist/
npm run typecheck     # Strict TypeScript check
npm run lint          # ESLint 10 (strictTypeChecked + react-hooks + native-host)
npm run format        # Format with Prettier
npm run format:check  # Check formatting
npm run zip           # Package release/pulse-plus-<version>.zip
```

---

## Manifest V3, Web Audio & CLI Limitations

- **User gesture required for tab capture:** Chromium does not allow silently capturing background tabs without a user action (clicking **Pulse+** or pressing `Alt + Shift + E`).
- **Limiter lookahead:** The Brickwall Limiter uses a 5 ms lookahead buffer to guarantee zero clipping.
- **macOS `pods-control`:** Uses private macOS audio APIs; Conversation Awareness requires AirPods to be selected as the macOS audio output device.
- **Windows `librepods-ctl`:** Requires the LibrePods desktop app running in the tray; CLI is write-only and does not support reading back status or toggling Conversation Awareness.
