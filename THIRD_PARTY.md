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

The unmodified SheetJS CE file is included under `vendor/` with its
[license](vendor/xlsx-LICENSE). SHA-256:
`cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`.

npm dependencies are pinned in package-lock.json. Development tests use
Playwright, axe-core and pdf-lib, and require separately installed Chrome
and FFmpeg. Those tools are not distributed in the desktop app.
