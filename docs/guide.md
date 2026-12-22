# ConField user guide

**Version 1.6.4 Teacher Daily Candidate (Public beta baseline: v1.5.4-beta.1) · English and Simplified Chinese for Apple silicon Macs**

[GitHub releases](https://github.com/sashimis/ConField/releases/tag/v1.5.4-beta.1) · [简体中文手册](guide.zh-Hans.md) · [Send feedback](https://github.com/sashimis/ConField/issues/new/choose)

## Open ConField and manage workspaces

ConField runs locally on Apple silicon Macs (macOS 13 deployment target) without an account, AI service, Python runtime or external database. The build uses an ad hoc code signature and is not notarized by Apple.

Open **Backup & recovery** in the sidebar. The default folder is `~/Library/Application Support/ConField/Workspace-Safe/`. V1.6.2 and earlier use a separate folder. If you used V1.6.3, make a verified backup in that version before switching. This build upgrades its safe workspace to schema 5; V1.6.3 cannot write to it afterward. Quit the previous version, keep a full copy, then review the import from the older workspace before merging. Legacy record revisions and preferences stay in the original folder. Confirm profile fields individually. You can skip same-ID conflicts and their dependent records. Possible duplicates are imported separately only if checked.

1. **Create a verified backup** on an independent disk. Copy the entire generated folder to another Mac. It includes current records, drafts, history and linked copies but not previous recovery snapshots. Keep a separate copy of the entire workspace after quitting to retain those snapshots.
2. **Restore from a backup** checks the selected folder before creating a separate workspace. Quit and reopen to switch. Your original workspace stays available under **Switch workspace**. A previous copy can be older and may require PDF reindexing.
3. **Recently deleted & replaced** recovers individual records without rolling back newer work. Recover the parent first if needed. Removing a PDF clears editor undo and redo. Older lesson text returns as a separate library entry.
4. Teaching forms are drafts until submitted. Reopen them on the desk or in Backup & recovery. On a write failure, save a separate emergency text copy before retrying.

## Switch languages

Choose **English** or **简体中文** at the top left of the window (close any open dialog first). Menus, built-in prompts and source location labels follow the active language, while existing drafts, notes, course records and filenames keep their original text.

## Read and cite without creating a project

1. On **My desk**, choose **Import PDFs or references** or drag up to 100 local files from Finder (UTF-8 BibTeX, RIS and CSL-JSON up to 8 MB and 1,500 records per batch).
2. Route each PDF as a **Project source** (cited by fieldwork footnote), **New reference**, or **Attach to an entry** (pairing with a specific edition). Files are copied only after confirmation.
3. Open a reference in **Read**, inspect the page or selectable **Text** layer, enter the printed page number separately from the physical PDF page, and save a page note.
4. Insert saved notes into a new independent draft or an existing draft, and preview bibliographies in GB/T 7714-2025 (numeric or note), APA 7 or Chicago 18 before exporting to Word or Markdown.

![Sample project showing the editor, draft outline and linked sources](workspace.png)

## Teaching workspace: delivery tracking and cross-term reuse

The **Teaching workspace** supports personal course preparation and actual session delivery tracking alongside your registrar's official schedule. Do not store student rosters, attendance sheets or grades.

1. **Separate courses from term offerings:** Course title, code, credits, program and description are shared across terms. Each term offering records its own section, weeks, assessment weights, syllabus text and class sessions.
2. **Record actual teaching delivery:** Record dates, periods, rooms, hours, lesson topics/plans, delivery status (**Planned**, **Taught**, **Cancelled**) and term-private after-class reflections as classes take place. Add regular weekly sessions or one-off extra sessions as needed.
3. **Link personal library materials:** Link textbooks, syllabi and session readings from your personal library, or drop a DOCX, TXT or Markdown file to extract plain text into teaching materials.
4. **Reuse across terms with per-field review:** Choose **Reuse next term** to carry over selected textbook links, syllabus sections, grading weights and regular lesson plans without copying old dates, rooms, delivery status, extra make-up classes or after-class reflections. Normal chapter/page/headcount ranges (such as `chapters 1-2` or `3-4 students`) are preserved intact; fields containing concrete calendar dates or possible personal identifiers are listed individually so you can choose whether to clear or keep each field.
5. **Archive, clean up and export:** Archive or delete unused courses (including the sample course), extra term records, redundant drafts and unreferenced PDF attachments. Export editable Word syllabi and lesson plans or formatted Excel teaching calendars.

Term reuse preserves hours per session by default. A closed term keeps its course name, code, credits, department and description as of closure. For legacy terms without an archived header, only the latest available values can be frozen. Other-course overlaps are warnings, not scheduling decisions.

For a week with multiple regular sessions, check the undated sessions individually against the registrar’s schedule. Before saving a lesson to the library, review the final title, folder and text. Possible identifiers are flagged, not automatically anonymized. Removing a sample course keeps library records by default. Only unchanged, unused sample records can be selected for cleanup.

## Organize fieldwork by session

Import PDFs, DOCX files, Markdown/text notes, spreadsheets (`.xlsx`, `.xls`, `.csv`, `.tsv`), audio, video and images into a research project. Assign a common **Session or case ID** (such as `A02`), mark specific lines, paragraphs, cells or timestamps, and cite them directly in your prose.

![A session ID, source memo and saved location on a spreadsheet](field-notes.png)

## Back up and protect your work

Use **Backup & recovery → Workspace folder** to locate the active folder. Quit before copying. No application-level encryption is applied.
