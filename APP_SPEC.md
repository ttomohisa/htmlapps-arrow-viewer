# Arrow Viewer — App Specification

## Final Help version information

- Share one version between the desktop footer and About this app. Keep the local-processing wording and the data and export behavior unchanged.

Version: v1.0.3

## v1.0.3 interface and release automation

- Hide the local-processing badge in phone layout (up to 620 CSS px). Keep the privacy explanation in Help and the desktop badge unchanged.
- Merging a PR to `main` triggers the GitHub Release workflow. It validates standalone HTML, creates the `v<app.config.json version>` annotated tag when absent, and publishes a GitHub Release with both readable and self-extracting HTML assets.
- If a published Release for the same version exists, skip without replacing it. If that tag exists at a different commit with no Release, stop instead of moving the tag. A failed publishing attempt can be retried via workflow dispatch on `main`.

## v1.0.3 additional correctness hardening

- Preserve Arrow columns named `__proto__` as own data properties in top-level records and nested Structs, without modifying object prototypes.
- Treat invalid List / Map and binary / string offsets as read errors instead of silently truncating or reading the wrong bytes.
- Reject IPC frames when the declared body extends past the physical file end, even if the missing bytes would fit into 8-byte alignment padding.
- In sort status and accessible UI labels, use disambiguated visible column names for repeated fields.
- Regression tests cover these cases across editable source and generated HTML variants.

## v1.0.3 data-correctness fixes

- Distinguish duplicate top-level and nested Struct field names by position; label repeated names with a stable numeric suffix in Table, Record and CSV, without altering the source schema.
- Resolve IPC Stream dictionary replacements and deltas as of each record-batch offset, including backward page navigation and cached batches.
- Decode Map entry keys and values by their child positions, regardless of the names chosen in the schema. Preserve duplicate Map keys as pairs instead of silently dropping them.
- Display negative-scale Decimal values using their actual coefficient and scale, retaining exact sorting and CSV text.
- Keep microsecond and nanosecond Timestamp fractions (including times before 1970) in display and CSV.
- Add regression tests for these cases to the source, readable HTML, root download and self-extract suites. No external dependencies or runtime network requests are introduced.

## Purpose

Open Apache Arrow IPC File / Stream inputs locally and inspect their schema, metadata, record batches, dictionaries, and rows without uploading files.

## v1.0.1 scope

- Open one or more `.arrow`, `.arrows`, or `.ipc` files.
- Detect Arrow IPC File and Arrow IPC Stream containers.
- Show row count, root fields, record batch count, dictionary count, file size, metadata version, endianness, and metadata.
- Show schema as a hierarchical tree or raw JSON.
- Show record batch row counts, metadata/body sizes, and offsets.
- Preview rows with 50 / 100 / 250 / 500 / 1,000 rows per page.
- Read only record batches needed for the current page and keep a small recent-batch cache.
- Table / Record views, visible-column selection, current-page sorting, and Cell Inspector.
- Sortable column headers are native keyboard-operable buttons. Activate repeatedly to cycle ascending, descending, and source order; expose the active direction with `aria-sort`.
- Show a localized current-page sort summary and Clear sort in both Table and Record views, including when the sorted column is hidden. Clearing sort restores source order without reading another batch.
- Declared decimal columns (including dictionary-encoded decimals) sort by exact signed coefficients at their common scale, without Number conversion. Nulls remain last and equal values preserve source order; displayed and exported decimal strings are unchanged. Ordinary text and composite sorting retain their existing behavior.
- Compare complete binary/nested values rather than abbreviated previews. Prepare each comparison key once per sort, preserve exact primitive Number/BigInt comparisons, keep nulls last in both directions, and keep ties in source order.
- Sorting is page-local and per file. Page/page-size changes clear it; switching views, hiding columns, changing language, and returning to a loaded tab preserve it. Stale header callbacks cannot sort a newer page or another file.
- Decode common primitive values, timestamps, List / Struct nested values, and dictionary-encoded fields used by the included fixtures.
- Copy or save only the successfully loaded current page as CSV. Disable and guard both actions while the selected page is unread, loading, or failed; a successful empty page may export headers.
- A newer page/page-size read owns rows, loading, errors, and export readiness. Discard older completions and prevent closed files from committing inspection, page, dictionary, or batch-cache results.
- Preserve successfully loaded background tabs, per-file filenames, visible-column order, and current-page sorting.
- Copy schema only when that file has a parsed header, even if its row read is still pending or has failed.
- CSV, Cell Inspector/copy, and expanded records retain complete binary bytes in space-separated lowercase hexadecimal, including nested values. BigInt values serialize as decimal strings. Only compact table/record summaries abbreviate binary values.
- Register all supported files before inspecting them during multi-file selection/drop, so one invalid file does not prevent the rest from opening.
- Keep status, errors, overview, schema, metadata, record batches, dictionaries, and data scoped to each file tab; switching tabs must never show stale state from another file.
- Allow additional file drag and drop while files are already open.
- Japanese / English UI, responsive mobile bottom navigation, and multiple-file tabs.

## Non-goals for v1.0.1

- Editing or rewriting Arrow IPC files.
- Feather as an advertised supported format.
- LZ4 / ZSTD compressed IPC body-buffer decoding.
- SQL/query engine.
- Whole-file CSV export.

## Privacy

Runtime network access is blocked by CSP (`connect-src 'none'`). Selected files are read with browser file APIs and stay on the device.

## Page lifecycle acceptance criteria

- File inspection is pending / reading / ready / error and owned by the open file lifecycle.
- Page data is unread, loading, successful (including zero rows), or failed. Beginning a page read clears previous rows, errors, and export readiness.
- Closing a file invalidates in-flight work. Switching tabs does not invalidate a valid background read, but that read cannot repaint the active tab.
- Late clipboard completion cannot announce CSV success for a different file/page request.
- The normal build synchronizes the root `arrow-viewer.html` download; custom output builds leave it unchanged. Source, standalone, root, and self-extracted runtime behavior share the regression suite.

## Header consistency

- Use EN in Japanese UI and JA in English UI, with localized target-language accessible names and titles.
- Preserve 完全ローカル処理 / Fully local processing and localized Help labels/titles.
- Show the current version from `app.config.json` as `vMAJOR.MINOR.PATCH` in the desktop footer. Keep it available in Help at every width.

## Dialog layout acceptance

- Help, Cell Inspector, and visible-column dialogs use a bounded viewport height with a fixed header and independently scrolling body.
- Narrow screens retain the safe-area-aware bottom sheet; the body fits below the header without a second outer scrollbar.
- Background scrolling is locked while a modal is open. Native Close, Escape, backdrop dismissal, and focus behavior remain intact.

## Offline application information

- Keep the app title, language switch and Help in the header. Use the desktop footer for the version, the app license and the configured GitHub link. At 820 CSS pixels or less hide the informational footer, preserving controls and operational notices.
- Finish Help with a collapsed **アプリ情報 / About this app** section. Show the same release version, a UTC build timestamp and the original license. Keep the source address readable offline. A repository link opens only at the user's request.
- Copy only the public app name, version, build time, variant and source revision when available. If clipboard access fails, offer the same text for manual copying. Never read the clipboard or include file paths or user input in this operation.
- Test both languages with a keyboard, a narrow viewport and a clean offline browser. Verify the last line of the license is reachable, Escape closes Help and keyboard focus returns to the trigger.
- Keep `src/app-info.json` aligned with `LICENSE`, the repository configuration and the actual distributed components. The builder reads these files locally through `scripts/expand-app-info.ps1`. Review the original attribution, license, notice, applicable source and distribution terms before changing a component or its recorded digest. Bundled text hashes use UTF-8 without BOM, trimmed and with LF line endings.

## v1.0.4 — Interaction requirements

Use one keyboard stop for the file picker and one for the data area. Move between cells with the arrow keys, Home or End, open details with Enter, and leave the table with Tab.

## v1.0.5 — Interaction requirements

Use Tab to reach the file name and its close button separately. Focus stays in the file list when you switch files or close one of several files. You can also focus the file details table and scroll with the arrow keys.
