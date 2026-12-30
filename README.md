# ConField · 闻见 (1.7.0 Data Interop Preview)

[Public beta v1.5.4-beta.1](https://github.com/sashimis/ConField/releases/tag/v1.5.4-beta.1) · [English guide](docs/guide.md) · [简体中文手册](docs/guide.zh-Hans.md) · [Report a problem or suggest a feature](https://github.com/sashimis/ConField/issues/new/choose)

ConField is a local-first desktop workspace for academic reading, fieldwork, cited writing and university teaching preparation. Start with a paper, a reading note, a blank draft or a course record—no online account, cloud database or external AI service is required.

**1.7.0-preview.1 is a local data-interop preview** (GitHub public release remains `v1.5.4-beta.1`). It upgrades local storage under `~/Library/Application Support/ConField/Workspace-Safe/` to SQLite schema 6 (with automatic pre-migration backups), adds a strict read-only local Zotero bridge (`?mode=ro` + `PRAGMA query_only=ON`, on-demand PDF pinning, `Zotero-Outbox`), dedicated-subfolder Obsidian Markdown 3-way sync with controlled compiled cards, and the Stitch V7 Deep Cypress navigation rail.

**Before testing:** Quit both versions and back up the entire workspace. Use Backup & recovery to migrate a copy of the earlier Workspace. Older versions must not be used to edit the new format. Review materials, notes and conflicts before merging older copies. Back up V1.6.3 first: this version upgrades that workspace automatically; reopening it in V1.6.3 is blocked. Database snapshots are not full backups.

![ConField editor with a fictional field study](docs/workspace.png)

## Core workflows

1. **Read and cite without creating a project:** Drag PDFs and BibTeX, RIS or CSL-JSON files into ConField. Pair PDFs with specific editions, save page notes (keeping printed page numbers distinct from PDF physical pages), and write notes into independent or project drafts with GB/T 7714-2025, APA 7 or Chicago 18 bibliographies.
2. **Organize fieldwork evidence:** Group recordings, tables, interview transcripts and field notes by session ID, mark exact lines/cells/timestamps, and export native Word footnotes or Markdown.
3. **Record teaching delivery and reuse course plans:** Maintain long-term course profiles separate from term offerings. Record actual class dates, rooms, periods, taught/cancelled status, lesson plans and private after-class reflections according to your institution's schedule. Reuse syllabi, textbooks, grading weights and lesson plans across terms with field-level review of flagged dates or personal identifiers.

![A spreadsheet and a saved source marker](docs/field-notes.png)

## 使用简体中文

在左上角选择 **简体中文**。可直接研读文献、记页笔记并写入独立文稿，也可在“教学工作台”按实际授课安排登记每次课的主题、学时、状态与课后记录，并在新学期复用大纲、考核占比和常规教案。应用默认使用 `~/Library/Application Support/ConField/Workspace-Safe/`，支持从旧版工作区只读复制导入既有资料，不改动原目录文件。详见 [简体中文手册](docs/guide.zh-Hans.md)。

## Before you start

- **System:** Apple silicon, macOS 13 deployment target. Ad hoc signed, not notarized by Apple.
- **Data:** Stored locally in `ConField.sqlite` and `Sources/` under `~/Library/Application Support/ConField/Workspace-Safe/`. The backup wizard copies current records, version history and linked files into a new folder; it excludes old recovery snapshots. Schema upgrades create automatic `.sqlite` snapshots in `Backups/`. Quit before backing up the folder. No application-level encryption is added; do not store student rosters, grades or attendance sheets.
- **Limits:** Scans require an existing text layer for search (no OCR or audio transcription). Teaching records are for personal preparation and delivery tracking, not official registrar scheduling.

## Build and test from source

Use Apple silicon, Xcode Command Line Tools (macOS 13 deployment target), Node.js 22.13+ (24 recommended for QA) and npm:

```sh
npm ci --ignore-scripts
npm run build
```

Build outputs are written to `build/v170/`. Run `npm test` (with `CHROME` and `FFMPEG` available) to execute synthetic fixture generation, native macOS QA (`first`, `reopen`, `resumeCourse` and red-team migration/delete/reuse/interop checks), offline accessibility/layout sweeps and export checks. Opening the exports in desktop Word and Excel is a separate acceptance step.

## License

Original ConField code is licensed under [Apache-2.0](LICENSE). Bundled software, citation styles and locales retain their own licenses, including `citeproc-js` 2.5.0 distributed with its unmodified source in `Contents/Resources/citeproc_commonjs.js` under CPAL-1.0. See [THIRD_PARTY.md](THIRD_PARTY.md), [NOTICE](NOTICE) and [CHANGELOG.md](CHANGELOG.md).
