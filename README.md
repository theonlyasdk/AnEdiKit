# AnEdiKit

AnEdiKit is a lightweight, all-in-one desktop toolkit for creators that combines FFmpeg video and audio utilities, a yt-dlp media downloader, PDF Studio tools, and on-device neural image processing into a single desktop application built with Tauri v2, Rust, and React. It also includes an extensible User Kits macro engine for creating custom GUI workflows with JavaScript.

## Screenshots

![Dashboard](docs/screenshots/1.0.0/dashboard.png)
*Dashboard: Smart file/URL drop router and categorized workspace for FFmpeg, yt-dlp, Image AI, and PDF Studio tools.*

![Video Conversion](docs/screenshots/1.0.0/convert_video.png)
*Video Conversion: Transcode video formats with customizable codecs, quality presets, hardware acceleration, smart output routing, and live CLI preview.*

![Media Downloader](docs/screenshots/1.0.0/download_video.png)
*Media Downloader: Download video and audio streams via yt-dlp with resolution presets, metadata embedding, and live command preview.*

![Theme Presets & Settings](docs/screenshots/1.0.0/settings.png)
*Dual-Mode Theme Presets: 14 curated themes with Light & Dark variations, acrylic glass controls, and custom Theme Builder.*

![Command Palette](docs/screenshots/1.0.0/command_palette.png)
*Command Palette (`Ctrl+K`): Instant keyboard-driven navigation across tools, actions, and themes.*

For full reference captures across all desktop tools, mobile views, and dialogs, see the [Screenshots Index](docs/screenshots/README.md).

## Features

### Video & Audio Processing (FFmpeg)
- **Video Conversion**: Transcode video files across MP4, MKV, WebM, MOV, AVI, and other formats with customizable codecs (H.264, HEVC, AV1, VP9), CRF quality presets, and resolution scaling.
- **Audio Extraction & Conversion**: Extract audio tracks from video or transcode audio files across MP3, M4A, FLAC, WAV, Opus, and OGG formats.
- **Audio Tag & Metadata Editor**: Edit ID3 tags (title, artist, album, track, year, genre) and manage embedded album artwork with a conjoined queue view.
- **Precision Trimming & Waveform**: Trim clips using an interactive waveform scrubber (click / shift-click In & Out) with instant lossless stream copying or frame-accurate re-encoding.
- **Targeted Media Compression**: Compress video and audio to fit target file sizes (Discord, WhatsApp, Email, or custom megabyte limits) with automatic bitrate budgeting.
- **Speed & Motion / Aspect Crop / Stabilize / Normalize / Loop**: Retime playback speed, crop to social aspect ratios with visual framing preview, stabilize shaky footage, loudnorm audio, and loop clips.
- **Media Concatenation & Merging**: Join multiple video or audio tracks into a single continuous stream.
- **Audio Track Replacement & Muting**: Strip unwanted audio from video files or mux custom audio tracks with volume mixing.
- **GIF & Frame Extraction**: Generate high-quality animated GIFs with custom palette generation or export image sequence frames.
- **Custom FFmpeg Execution**: Run custom argument strings with real-time log output and stream progress tracking.

### Media Downloader (yt-dlp)
- **Video & Audio Downloads**: Download media streams in single video, audio-only (MP3, M4A, FLAC, Opus), and subtitle/thumbnail extraction modes with live URL media preview.
- **Playlist & Batch Queueing**: Download full playlists and channels with dual-progress tracking for both current item and overall batch completion.
- **Global Downloader Settings**: Centralized configuration for browser cookie authentication (Chrome, Firefox, Edge, Brave, Opera, Vivaldi), download speed limits, SponsorBlock segment removal, and custom flags.

### On-Device Neural Processing (Image & AI)
- **Background Remover**: Isolate subjects and remove backgrounds locally without uploading files to third-party services.
- **AI Image Upscaling & Restoration**: Enhance image resolution and quality with local deep-learning models.
- **Image Vectorizer & Crop**: Trace raster graphics (PNG, JPG) into scalable SVG vectors or crop interactively.
- **Interactive Comparison**: Review results side-by-side or with a split slider before saving.

### PDF Studio
- **Document Operations**: Merge, split, compress, rotate, watermark, extract pages/text, protect/unlock, and convert to/from PDF in a dedicated split-pane workspace with live metadata inspection.

### Workspace, Themes & Architecture
- **Command Palette & Keyboard Navigation**: Jump to any tool, action, or theme mode via `Ctrl+K`, toggle the collapsible mini-rail sidebar with `Ctrl+B`, and execute active tools with `Ctrl+Enter`.
- **Dual-Mode Theme Engine**: 14 built-in presets with both **Light** and **Dark** variations (`AnEdiKit`, `Catppuccin`, `Tokyo Night`, `Dracula`, `Nord`, `Gruvbox`, `One Dark Pro`, `Monokai Pro`, `Solarized`, `Rosé Pine`, `Kanagawa`, `Everforest`, `GitHub`, `Ayu`), plus a live Theme Builder with Acrylic/glass opacity, blur, and corner radius controls.
- **Smart Output Destination**: Automatically routes outputs to task-appropriate user folders (`Music`, `Videos`, `Pictures`, `Documents`) when no custom folder is configured.
- **Hardware Acceleration**: Support for NVIDIA NVENC (CUDA), Intel QuickSync (QSV), AMD AMF, and DirectML hardware encoders with automatic CPU fallback and one-click GPU auto-configuration.
- **User Kits Macro Engine**: Create custom GUI tools and automated workflows with JavaScript and live execution.

## Development & Building

Comprehensive prerequisites, setup instructions, packaging options, and screenshot tooling are documented in [Building AnEdiKit](docs/building.md).

Quick start:
```bash
npm install
npm --prefix frontend install
npm run tauri dev
```

Run tests & typechecks:
```bash
npm test
npm --prefix frontend run typecheck
```

Build release packages:
```bash
npm run build:release
```

## Tech Stack

- Desktop Framework: Tauri v2
- Backend Systems: Rust (`serde`, `serde_json`, `rfd`, `window-vibrancy`, `zip`, `tauri-plugin-opener`)
- Frontend Interface: React 19, TypeScript, Vite 8, shadcn/ui (`@base-ui/react`), Tailwind CSS v4, Zustand, Remix Icon
- Media Processing: FFmpeg, yt-dlp, Deno
- AI & Document Processing: Python 3, `rembg`, `onnxruntime`, `opencv-python`, `Pillow`, `pypdf` / `pdf2image`

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
