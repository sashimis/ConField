# Third-party software

The Apache-2.0 license at the root applies to original ConField code.
Bundled software and its dependencies keep their original licenses.
The build collects notices into `Contents/Resources/LICENSES.txt`.

| Component | Version | License | Source |
| --- | --- | --- | --- |
| Quill | 2.0.2 | BSD-3-Clause | https://github.com/slab/quill |
| Lucide | 1.8.0 | ISC and included icon notices | https://github.com/lucide-icons/lucide |
| docx | 9.6.1 | MIT | https://github.com/dolanmiu/docx |
| JSZip | 3.10.1 | MIT option | https://github.com/Stuk/jszip |
| Papa Parse | 5.5.3 | MIT | https://github.com/mholt/PapaParse |
| SheetJS CE | 0.20.3 | Apache-2.0 | https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js |
| PDF.js (`pdfjs-dist`) | 3.11.174 | Apache-2.0 | https://github.com/mozilla/pdf.js |

The unmodified SheetJS CE file is included under `vendor/` with its
[license](vendor/xlsx-LICENSE). SHA-256:
`cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`.

The unmodified PDF.js 3.11.174 browser bundles (`pdf.min.js`, `pdf.worker.min.js`)
and [license](vendor/pdfjs/LICENSE) are included under `vendor/pdfjs/` for the
cross-platform Rust + Tauri v2 host (macOS & Windows). The Rust host uses
Apache-2.0 / MIT crates (`tauri` 2, `rusqlite` bundled SQLite + FTS5, `sha2`,
`base64`, `image`, `rfd`, `fs2`, `dirs`, `open`, `chrono`, `regex`, `serde`).

npm dependencies are pinned in package-lock.json. Development tests use
Playwright, axe-core and pdf-lib, and require separately installed Chrome
and FFmpeg. Those tools are not distributed in the desktop app.

## Citations and bibliographic data

- Citation.js core and its BibTeX and RIS plugins, 0.9.0, are distributed under MIT. See [Citation.js](https://github.com/citation-js/citation-js). esbuild is a build tool, not a runtime service.
- This distribution uses the **CPAL 1.0** option for [citeproc-js](https://github.com/zotero/citeproc-js) 2.5.0, original code copyright 2009–2019 Frank Bennett. The upstream license notice also offers the AGPL option. This does not change the Apache-2.0 license on original ConField code. See [CPAL 1.0](vendor/CPAL-1.0.txt) and [AGPL 3.0](vendor/AGPL-3.0-or-later.txt).
- Source and build notice (2026-12-20): ConField contributors used esbuild to bundle and minify the unmodified npm processor for the offline web view. No processor source changes were made. The exact editable source is included next to this notice as `Contents/Resources/citeproc_commonjs.js` in the app, with its original header. To obtain it from source, install the locked dependencies and see `node_modules/citeproc/citeproc_commonjs.js` (SHA-256 `5c35342927798f82c8e080aab28432005bf7c146317355e180e43266f222a1ef`). The build recipe is in [build.cjs](build.cjs).
- The [CSL styles](https://github.com/citation-style-language/styles) include APA 7 (Brenton M. Wiernik and contributors), Chicago 18 author-date (Andrew Dunning) and two GB/T 7714-2025 styles (Zeping Lee). The [CSL locales](https://github.com/citation-style-language/locales) supply English and Simplified Chinese terms. All six files retain their upstream headers and authorship in [vendor/csl](vendor/csl/) and in the app's LICENSES.txt. The originals are bundled without editorial changes under [CC BY-SA 3.0](vendor/CC-BY-SA-3.0.txt). Style names do not imply endorsement or certified compliance.
- SQLite and PDFKit are supplied by macOS. No bibliography service, research database or AI account is required.
