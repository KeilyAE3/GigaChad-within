# Runtime Package

This folder contains the minimal packaging flow for a launcher-delivered app package.

## Why wheelhouse instead of committing `.venv`

Do not commit or ship a prebuilt `.venv` from the repository. Virtual environments are tied to a local Python install, operating system, CPU architecture, and sometimes absolute paths. They also include generated files that are larger than the dependency wheel files.

The package instead ships a `wheelhouse` directory. The launcher can unpack the package and run `install.ps1`, which creates a local `.venv` beside the app files and installs Python dependencies from bundled wheels.

`package-manifest.json` names the install entrypoint so the launcher has a stable file to read after extracting the ZIP.
The bundled Python wheels are built for Windows CPython 3.11 by default because `PyAudio` does not provide wheels for every new Python release.

## Build a package

Build the DesktopMate Windows folder distribution first. The package script expects
`DesktopMate/release/win-unpacked/DesktopMate.exe` to exist and fails instead of
creating an incomplete ZIP when it is missing.

```powershell
cd C:\study\jabis\DesktopMate
npm.cmd install
npm.cmd run package
```

Run from the repository root on the same OS family as the launcher target:

```powershell
cd C:\study\jabis
powershell -ExecutionPolicy Bypass -File .\packaging\build-package.ps1
```

The result is:

```text
release-packages/GigaChad-within-package.zip
```

Upload that ZIP to the server and let the server return it as a plain file response.

The package includes runtime app folders such as `AiBridge`, `DesktopMate`, `webcam_inbeom`, `database_by_json`, and `event-bridge`. Development handoff assets such as `blooky_shimeji_frames_128` are intentionally excluded.
The DesktopMate Electron distribution is included at:

```text
DesktopMate/release/win-unpacked/
```

## Install after download

After the launcher downloads and extracts the ZIP, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

This creates:

```text
.venv/
```

inside the extracted package folder.

## Notes

- Python itself is still expected to exist on the target PC.
- Python 3.11 is expected by default. Use `-PythonVersion` only with a wheelhouse built for the same Python version.
- The server does not need Python dependencies installed just to host this ZIP.
- If a dependency wheel is unavailable for the current Python version, build the package with a Python version supported by that dependency set.
