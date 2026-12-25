#!/usr/bin/env python3
"""Version-sync gate: package.json, tauri.conf.json, Cargo.toml/lock, and AboutModal must agree.

Usage:
    python tools/Scripts/check_versions.py            # check only (CI-friendly)
    python tools/Scripts/check_versions.py --fix      # rewrite manifests & AboutModal to package.json version

Exit code is non-zero on mismatch (without --fix).
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
ABOUT_MODAL_PATH = ROOT / "frontend" / "src" / "components" / "modals" / "AboutModal.tsx"


def read_package_version() -> str:
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def read_tauri_version() -> str:
    return json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))["version"]


def read_cargo_version() -> str:
    text = (ROOT / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8")
    m = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
    assert m, "no version in Cargo.toml"
    return m.group(1)


def read_cargo_lock_version() -> str | None:
    cargo_lock = ROOT / "src-tauri" / "Cargo.lock"
    if not cargo_lock.is_file():
        return None
    text = cargo_lock.read_text(encoding="utf-8")
    m = re.search(r'name\s*=\s*"anedikit"\r?\nversion\s*=\s*"([^"]+)"', text)
    assert m, "no anedikit entry in Cargo.lock"
    return m.group(1)


def read_about_version() -> str:
    text = ABOUT_MODAL_PATH.read_text(encoding="utf-8")
    m = re.search(r'\bv(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b', text)
    assert m, "no version badge in AboutModal.tsx"
    return m.group(1)


def main() -> None:
    pkg = read_package_version()
    tauri = read_tauri_version()
    cargo = read_cargo_version()
    cargo_lock = read_cargo_lock_version()
    about = read_about_version()
    print(
        f"package.json: {pkg} | tauri.conf.json: {tauri} | "
        f"Cargo.toml: {cargo} | Cargo.lock: {cargo_lock or 'n/a'} | AboutModal.tsx: {about}"
    )
    all_match = (
        pkg == tauri == cargo == about
        and (cargo_lock is None or cargo_lock == pkg)
    )
    if all_match:
        print("OK: versions in sync")
        return
    if "--fix" not in sys.argv:
        raise SystemExit(
            f"version mismatch (package={pkg} tauri={tauri} cargo={cargo} "
            f"lock={cargo_lock} about={about}); rerun with --fix"
        )

    if tauri != pkg:
        tauri_path = ROOT / "src-tauri" / "tauri.conf.json"
        tauri_data = json.loads(tauri_path.read_text(encoding="utf-8"))
        tauri_data["version"] = pkg
        tauri_path.write_text(json.dumps(tauri_data, indent=2) + "\n", encoding="utf-8")

    if cargo != pkg:
        cargo_toml = ROOT / "src-tauri" / "Cargo.toml"
        text = cargo_toml.read_text(encoding="utf-8")
        text = re.sub(r'^version\s*=\s*"[^"]+"', f'version = "{pkg}"', text, count=1, flags=re.M)
        cargo_toml.write_text(text, encoding="utf-8")

    cargo_lock_path = ROOT / "src-tauri" / "Cargo.lock"
    if cargo_lock_path.is_file() and cargo_lock != pkg:
        lock = cargo_lock_path.read_text(encoding="utf-8")
        lock = re.sub(
            r'(name\s*=\s*"anedikit"\r?\nversion\s*=\s*)"[^"]+"',
            rf'\g<1>"{pkg}"',
            lock,
            count=1,
        )
        cargo_lock_path.write_text(lock, encoding="utf-8")

    if about != pkg:
        about_text = ABOUT_MODAL_PATH.read_text(encoding="utf-8")
        about_text = re.sub(
            r'\bv\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b',
            f"v{pkg}",
            about_text,
            count=1,
        )
        ABOUT_MODAL_PATH.write_text(about_text, encoding="utf-8")

    print(f"fixed manifests and AboutModal.tsx to {pkg}")


if __name__ == "__main__":
    main()
