# Repository Agent Instructions

## Release Checklist & Screenshots

For every release (`vX.Y.Z`), complete these steps before tagging and publishing:

1. **Sync Versions**: Update the version in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` (via `python tools/Scripts/check_versions.py --fix`), and `frontend/src/components/modals/AboutModal.tsx`. Verify with `python tools/Scripts/check_versions.py`.
2. **Verify Tests & Build**:
   - `npm test` (unit tests)
   - `npm --prefix frontend run typecheck` (`tsc --noEmit`)
   - `npm --prefix frontend run build` (`tsc -b && vite build`)
3. **Generate Release Screenshots**:
   - Serve the built `frontend/dist` and capture crisp `1280×800` (`1.5x` DPI) PNG screenshots via headless Chrome / CDP into `docs/screenshots/<version>/` (covering `dashboard.png`, `convert_video.png`, `download_video.png`, `trim_and_cut.png`, `background_remover.png`, `pdf_studio.png`, `settings.png`, and `command_palette.png`).
   - Add an inline `## <version>` screenshot gallery section (and summary table row) to `docs/screenshots/README.md`.
   - Update `README.md` screenshot image links to point to `docs/screenshots/<version>/`.
4. **Build & Publish**:
   - Run `npm run build:release` to produce the Windows installers (`portable.exe`, `installer.msi`, `setup.exe`) and `build/SHA256SUMS.txt`.
   - Commit, tag `v<version>`, push to `origin main`, and publish the GitHub release with changelog, SHA-256 checksums, and release assets.
