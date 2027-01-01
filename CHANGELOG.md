# Changelog

## v1.0.6 - 2027-01-01

- Close the selected file on phones and return focus to the file selector or the file picker.
- Use the keyboard to scroll metadata, record batches, Raw schema, expanded records and long cell values. Keep focused content and CSV notifications clear of the mobile navigation bar.
- Keep dialogs open when using the keyboard to expand app information or change column selections.
- Distinguish missing values from the string `"null"` in Table and Record views with muted italic text.
- Update accessible names, common read errors and active CSV notifications when switching between Japanese and English.
- Require at least one visible column and prevent CSV copy or save when no data columns are available.
- Correct the standalone download instructions and document the separate 620px and 820px layout breakpoints.

## v1.0.5 - 2026-12-27

- Use Tab to reach the file name and its close button separately. Focus stays in the file list when you switch files or close one of several files. You can also focus the file details table and scroll with the arrow keys.

## v1.0.4 - 2026-12-26

- Use one keyboard stop for the file picker and one for the data area. Move between cells with the arrow keys, Home or End, open details with Enter, and leave the table with Tab.
- Place the version and app license in the desktop footer. Make version details, source and the license available offline in Help on phones and desktops.
- Add a version-only copy action with a manual fallback when clipboard access is denied.

## v1.0.3 - 2026-11-13

- Hide the local-processing badge on phones (620px and below); retain the desktop badge and privacy wording in Help.
- Add a post-merge `main` workflow to build, validate, create an annotated `v1.0.3` tag and publish a GitHub Release with two standalone HTML downloads. Skip already-published versions and never move existing tags.
- Test the phone badge and release workflow configuration during PR checks.
- Fix the first-publication release workflow: missing tags/releases are now normal conditions, not fatal PowerShell lookup errors. PR CI also exercises the same release preflight read-only.

- Preserve independent values for duplicate root and Struct field names and disambiguate repeated Table/Record/CSV labels.
- Apply IPC Stream dictionary replacements/deltas at their record-batch positions, including backward navigation.
- Read Map entries by key/value child position and preserve duplicate map keys.
- Correct negative-scale Decimal display and preserve Timestamp microsecond/nanosecond digits, including before the Unix epoch.
- Add focused regression tests for all five data correctness issues.
- Guard columns named `__proto__` against being lost in top-level and Struct rows; reject corrupt List / Map and string / binary offsets instead of silently showing misleading values.
- Reject truncated IPC message bodies even when the missing bytes are within the alignment-padding allowance.

- Move only the lower informational footer version to the end of Help. Preserve the existing 620px phone hiding for that version, the header version, and the footer name and local-processing wording. No parser, data, export, dependency, or version changes.

## v1.0.2 - 2026-10-10

- Keep dialog bodies within short windows without nested outer scrollbars, preserving the close control and narrow bottom sheet.
- Prevent the background page from scrolling while a dialog is open.

## v1.0.1 - 2026-10-06

- Fix numeric ordering of declared Decimal columns using exact BigInt coefficients, preserving precision, null-last/stable ties, and displayed/exported text. Include the genuine Apache IPC fixture and precision/schema-type regressions.

- Standardize EN / JA header targets with localized accessible names and titles. Preserve the existing local-processing badge and Help localization.
- Synchronize canonical metadata and standalone header versions at v1.0.1.
- Add source, readable, root-download, and decompressed self-extract header regressions without changing data processing or responsive visibility.

- Add localized current-page sort status and Clear sort in Table and Record views, including hidden sorted columns.
- Make sortable headers native buttons with next-action labels, active `aria-sort`, and focus restoration after sorting.
- Fix long binary and nested-value sorting by preparing full comparison keys once per sort instead of sorting abbreviated previews; retain exact primitive comparisons, null-last ordering, stable ties, and source rows.
- Guard retained header callbacks against inactive files, loading/failed pages, and replaced page results.

- Keep page reads and file closure generation-owned so stale results cannot overwrite current rows, errors, loading, or export readiness.
- Disable and guard CSV until the selected page loads successfully; allow successful empty-page headers and guard schema copy before inspection completes.
- Preserve complete binary and nested values in CSV, Cell Inspector/copy, and expanded records while retaining compact previews.
- Add callback/decoder regression tests for all release surfaces and synchronize the root HTML download during normal builds.

## v1.0.0 - 2026-09-04

- First stable release.
- Finalize the shared Data Viewer-series UI and per-file tab state handling.
- Verify multi-file loading, invalid-file isolation, paging, Cell Inspector, CSV export, Japanese/English UI, and mobile layout.
- Finalize the Browser Kitty `#16624F` labeled-file + magnifier SVG icon and favicon.
- Refresh release documentation and Japanese/English screenshots.

## v0.1.6
- redesign the Viewer icon as a labeled file with a magnifying glass
- use Browser Kitty primary color `#16624F` for the app icon and favicon
- keep the header icon and `assets/favicon.svg` visually consistent

## v0.1.5
- update the app icon and favicon to make the file type easier to recognize
- add a viewer-style magnifier motif while keeping the Browser Kitty look

## 0.1.4

- Align long filename and close-button accessibility with the other Data Viewer apps.
- Translate remaining Japanese metadata and record-batch labels and align footer privacy wording.
- Remove patch-version-specific wording from help text.

## 0.1.3

- Scope the status banner to the active file tab so an invalid file error does not remain visible when switching to a valid file.
- Track per-file inspection state and progress while multiple Arrow files are being inspected.
- Keep data-preview errors associated with the file that produced them.

## 0.1.2

- Fix multi-file selection and drag and drop so every supported Arrow IPC file is registered before inspection starts.
- Isolate file inspection failures so one invalid file does not stop the remaining files from opening.
- Fix the missing `escapeHtml` helper that could stop processing after the first file.
- Accept additional drag and drop anywhere on the app after files are already open.
- Correct Arrow Viewer repository documentation that still contained Avro Viewer text.

## 0.1.1

- Fix data table and CSV rendering by restoring the missing `visibleFields` helper.
- Prevent valid Arrow IPC fixtures from being misreported as invalid due to that UI runtime error.

## 0.1.0

- Initial Arrow IPC File / Stream viewer.
- Added schema tree/raw views, metadata, record batch and dictionary information, paginated preview, Cell Inspector, and CSV export.
- Added local decoding for the Arrow types used by the included IPC fixtures.
