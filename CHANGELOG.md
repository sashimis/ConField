# ConField changelog

## v1.6.4-preview.1 · Local teacher daily-use candidate

- Review migration conflicts and dependencies. Select teacher profile fields explicitly. Older writers are blocked after the schema 5 upgrade.
- Keep per-session hours and self-authored readings on reuse, flag schedule overlaps and freeze course details at closure.
- Label recovered workspaces and allow deliberate discard of unsubmitted teaching forms.

## v1.6.3-preview.1 · Local recovery preview

- Block writes on an inconsistent workspace. Recover verified backups and previous copies in a separate directory.
- Add a verified portable backup, item recovery, emergency export and recoverable teaching forms. Guard redo and blank template fields.

## v1.6.2-preview.1 · Local data safety preview

- Preview and verify workspace merges, including independent draft materials, pins, unfinished notes, entry edits, reading positions and version citations. Protect existing copies and undo file moves on failed transactions.
- Snapshot protected operations, preserve note text on PDF removal, and block removal for current and historical citations. Create a writable draft on import into an empty independent collection.
- Check resource titles and folders, keep edited sample records, and handle multiple sessions per week without inventing times. Repeat the course and column headings on calendar printouts.

## v1.6.1-preview.1 · Local convergence: stable workspace, safe reuse and teaching delivery records

- Unify the daily local workspace at `~/Library/Application Support/ConField/Workspace/` (`org.confield.desktop`), with automatic pre-migration backups (`Backups/`) and SQLite schema `1/2 → 3` upgrade plus read-only copy import from `Beta-15`, `Preview-15`, `Preview-16` and `Independent-14`.
- Reconcile all `v1.5.4-beta.1` public compliance and documentation updates, bundling `Contents/Resources/citeproc_commonjs.js` under the CPAL-1.0 option.
- Replace silent whole-field blanking in cross-term reuse and library publishing with accurate date/identifier detection and per-field confirmation, preserving chapter ranges, page ranges, group sizes, year spans and grading weights.
- Focus the teaching workspace on recording actual teaching delivery (dates, rooms, sessions, status, after-class notes and linked materials) without over-constraining registrar schedules, and add archiving/deletion for courses, terms, drafts and PDF attachments with SQLite delete synchronization.

## v1.5.4-beta.1 · Read and write without a project

- Start with a personal library, page notes or independent drafts. Resume reading and recover unfinished notes.
- Drop files from Finder, choose a destination, distinguish editions, and attach PDFs to records. Exchange BibTeX, RIS and CSL-JSON.
- Find PDF text by page and reuse specific locations. Keep printed locators distinct from PDF positions. Write notes into a draft with or without citations.
- Preview bibliographies in GB/T 7714-2025 numeric or note style, APA 7 or Chicago 18 author-date. Export to Word or Markdown. Check quotations and confirm when restored and current metadata differ.
- Use a separate local SQLite workspace. **There is no automatic migration from 1.4.** Back up your existing files first.
- Public beta for Apple silicon only. Ad hoc signed, not notarized.

## v1.4.0-beta.3 · Bilingual edition

- Switch between English and Simplified Chinese from the project list or editor. The choice persists across restarts.
- Search in either language. The 12 built-in tools, sample project, citation labels and new draft outlines follow the selected language.
- Existing research content and custom templates stay in their original language. Switching does not reset the editor or its undo history.
- [English guide](docs/guide.md) · [简体中文手册](docs/guide.zh-Hans.md)

## v1.4.0-beta.2 · English edition

- English app menus, editor, dialogs, messages, sample project and 12 research tools.
- English citations and export labels, including locations recorded by the previous beta.
- English user guide, screenshots, installation notes and feedback forms.
- Existing project content, filenames and notes stay in their original language. Older attachment directories remain readable.

## v1.4.0-beta.1 · First public beta

- Introduced the Simplified Chinese interface, multiple research projects, autosave and draft history.
- Added citations for PDF pages, paragraphs, field notes, spreadsheet cells, audio, video and images.
- Added Word and Markdown export and a fictional reading room study.

Both builds target Apple silicon Macs and use ad hoc signatures. Neither is notarized by Apple.
