# Arrow Viewer

[![GitHub Pages](https://github.com/ttomohisa/htmlapps-arrow-viewer/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/htmlapps-arrow-viewer/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-0ea5e9)](https://ttomohisa.github.io/htmlapps-arrow-viewer/)

[日本語版 README](README.ja.md)

A privacy-focused, single-HTML viewer for opening Apache Arrow IPC File / Stream inputs and inspecting schema, metadata, record batches, dictionaries, and data without uploading selected files to a server.

Dialog contents remain scrollable in short or zoomed windows, and the background page stays still while a dialog is open.

## 🚀 Live demo

### [Open Arrow Viewer on GitHub Pages](https://ttomohisa.github.io/htmlapps-arrow-viewer/)

GitHub Pages delivers the initial HTML. After it loads, selected files are read and processed locally on your device. The app does not upload the file contents.

[![Arrow Viewer screenshot](assets/screenshot-en.png)](https://ttomohisa.github.io/htmlapps-arrow-viewer/)

## Features

- **Open Arrow IPC File and Stream inputs** — Detect both container styles for `.arrow`, `.arrows`, and `.ipc` files.
- **Inspect schema and metadata** — Review schema as Tree / Raw JSON, file metadata, metadata version, endianness, and footer/header information.
- **Review record batches and dictionaries** — Inspect batch row counts, offsets, metadata/body sizes, and dictionary information.
- **Read only batches needed for the current page** — Avoid expanding the entire file into a table at once.
- **Handle common Arrow values** — Decode primitive values, timestamps (including microsecond/nanosecond fractions), List / Struct / Map nested values, and dictionary-encoded fields covered by the viewer.
- **Inspect and export current-page data** — Use Table / Record views, column visibility, sorting, Cell Inspector, and CSV copy/save.
- **Control current-page sorting** — Use keyboard-accessible column headers to cycle ascending, descending, and source order. See the current sort and clear it from Table or Record view, even with the sorted column hidden.
- **Keep each file isolated** — Open multiple files without letting one file’s error or schema leak into another tab.
- **Keep Arrow values distinct** — Disambiguate repeated field names and use the dictionary version effective at each record batch. Preserve negative-scale decimals without rounding.

## Quick start

### Use the web demo

Just [open the demo](https://ttomohisa.github.io/htmlapps-arrow-viewer/). No installation or account is required.

### Use the standalone HTML

1. Download an HTML file from the [latest GitHub Release](https://github.com/ttomohisa/htmlapps-arrow-viewer/releases/latest). Choose the regular HTML or the smaller `.self-extract.html` file, which expands in your browser.
2. Open the saved file directly in a current Chromium-based browser, Firefox or Safari. You can work offline.

For the version on `main`, open [`arrow-viewer.html`](arrow-viewer.html) at the repository root and choose **Download raw file**. The `dist/` files are generated when you build locally.

### Build it locally

1. Download or clone this repository.
2. Double-click `build-standalone.bat` on Windows.
3. The build generates and verifies `dist/index.html` and `dist/index.self-extract.html`.
4. Open either generated file directly from your device.

Python, Node.js, and a local web server are not required. The builder uses Windows PowerShell and the built-in `tar.exe`.

## Usage

1. Add one or more `.arrow`, `.arrows`, or `.ipc` files.
2. Review detected format, row count, record batches, dictionaries, and metadata.
3. Inspect schema as Tree or Raw JSON.
4. Browse records with paging controls. Only record batches needed for the current page are read.
5. Switch between Table and Record views. Italic `null` marks a missing value. Open a cell to see its full contents. Activate a Table column header to cycle its sort. Use **Clear sort** in either view to restore source order. Changing the page or page size resets sorting.
6. In Table, open **Columns** and keep at least one column selected. You can hide the sorted column while leaving another visible.
7. Once the page loads, copy or save its visible columns as CSV. Export is disabled during reads, after a read failure or when the file has no columns. A zero-row page with columns exports the headers.

### File controls and keyboard navigation

- On phones (up to 620 CSS pixels wide), select a file and tap **Close**. Focus returns to the selector or, after the last file, to **Choose files**. Closing a file discards its view settings and leaves the original file unchanged.
- On desktop, Tab reaches the file name and close button separately. Focus stays in the file list when you switch or close a file while others remain open.
- Tab into metadata, record batches, the Raw schema, expanded records or cell contents. Use the arrow keys, Page Up, Page Down, Home and End to scroll. When only horizontal scrolling is available, Page Up, Page Down, Home and End move left and right.
- The table body has one Tab stop. Move between cells with the arrow keys, Home or End. Press Enter for details and Tab to leave the table.
- Use **EN** or **JA** to switch languages. Accessible names, read errors and visible CSV notifications follow the selected language.

## Automatic GitHub Releases

After a PR with a new `app.config.json` version is merged into `main`, `.github/workflows/release.yml` verifies the standalone build, creates an annotated `vMAJOR.MINOR.PATCH` tag, and publishes a GitHub Release with the readable and self-extracting HTML files attached. Published versions are not recreated; a tag pointing to another commit is never moved. If the workflow fails after the tag was created, re-run it on `main` after fixing the cause.

GitHub Actions requires `contents: write` for this workflow. GitHub Pages deployment remains a separate workflow.

## Publish with GitHub Pages

The repository includes a workflow that builds the standalone HTML and deploys `dist/` to GitHub Pages automatically.

1. Push the repository to GitHub as `htmlapps-arrow-viewer`.
2. Open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push to `main`, or manually run **Deploy standalone app to GitHub Pages** from the Actions tab.
4. After a successful deployment, the demo is available at `https://ttomohisa.github.io/htmlapps-arrow-viewer/`.

Each push to `main` runs the repository checks, rebuilds the standalone files, and publishes the verified `dist/` output when GitHub Pages is enabled.

## Development and build layout

```text
.
├─ src/index.template.html       # Application template
├─ app.config.json               # App metadata, version, and build settings
├─ dependencies.json             # Runtime dependency declarations
├─ dependencies.lock.json        # Dependency lock metadata
├─ build-standalone.bat          # Windows build entry point
├─ build-standalone.ps1          # Standalone HTML builder
├─ scripts/check-repository.ps1  # Repository/build verification
├─ arrow-viewer.html             # Checked-in standalone download
├─ dist/index.html               # Readable single-HTML artifact
├─ dist/index.self-extract.html  # Self-extracting single-HTML artifact
└─ .github/workflows/
   ├─ build-standalone.yml       # Build validation
   └─ deploy-pages.yml           # Automatic GitHub Pages deployment
```

### Build and verify

```bat
build-standalone.bat
```

Repository checks can also be run directly:

```powershell
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-repository.ps1
```

The build/verification flow checks the dependency lock, generates the standalone artifacts, verifies unresolved placeholders and runtime-network restrictions, and builds/verifies the self-extracting variant.

## Privacy and runtime network protection

The generated standalone HTML includes a Content Security Policy with `connect-src 'none'`. Selected files are read through browser file APIs and stay on the device. The app does not require analytics, telemetry, an external API, or a runtime CDN.

GitHub Pages delivers the initial HTML. After that, the files you select are processed locally. To work completely offline, open the downloaded HTML directly. At widths up to 820 CSS pixels, the **Fully local processing** badge and footer are hidden. Privacy details and version information remain in Help.

Apache Arrow is an Apache Software Foundation project. This viewer implements parts of the public Apache Arrow IPC specification and is not affiliated with or endorsed by the Apache Software Foundation.

The repository check requires Node.js 22+ and runs the page/output regression suite on source, readable, root-download, and self-extracted HTML. The tests use synthetic batch bodies and a minimal DOM model; they do not replace browser or complete IPC import checks. Default builds refresh `arrow-viewer.html`; custom `-OutputPath` builds leave it unchanged.

Decimal columns sort by their exact numeric values without rounding; displayed and CSV decimal text stays unchanged.

## Limitations

- Read-only: Arrow IPC files are not edited or rewritten.
- Feather is not advertised as a supported input format.
- The viewer cannot decode IPC body buffers compressed with LZ4 or ZSTD.
- CSV export covers the successfully loaded current page, preserving visible columns and sorting. It does not cover the whole file. Repeated column names use numbered labels in the preview and CSV.
- Sorting compares complete values, including binary bytes beyond the compact preview. Nulls stay last in either direction, and equal values keep their source order. Sorting reads no additional batches.
- CSV, Cell Inspector/copy, and expanded records include all binary bytes as space-separated hexadecimal, including nested values. Table previews and record summaries remain abbreviated.
- Schema copy becomes available once the file header is parsed, independently of row-read success. It retains original Arrow field names, including duplicates.
- This is a viewer rather than a SQL/query engine.

## Dependencies

Arrow Viewer does not bundle third-party runtime JavaScript libraries.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for format/project notices.

## Contributing

Bug reports and feature proposals are welcome through GitHub Issues. See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidance.

## License

Copyright © 2026 ttomohisa

Licensed under the [MIT License](LICENSE).

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard.
