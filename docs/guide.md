# ConField user guide

**Version 1.5.4-beta.1 · English and Simplified Chinese for Apple silicon Macs**

[Download the Mac app](https://github.com/sashimis/ConField/releases/download/v1.5.4-beta.1/ConField-v1.5.4-beta.1-macOS-arm64.zip) · [Release notes](https://github.com/sashimis/ConField/releases/tag/v1.5.4-beta.1) · [Send feedback](https://github.com/sashimis/ConField/issues/new/choose)

## Open ConField

Unzip the Mac download and open **ConField.app**. You can move the app without moving the workspace. The minimum deployment target is macOS 13. The app has not been tested on every supported system. It is ad hoc signed, not notarized by Apple, so macOS may prevent it from opening. See the [build instructions](../README.md#build-from-source) for an alternative.

ConField runs without an account, AI model, Python installation or external database. Start with fictional or de-identified material.

## Switch languages

[简体中文手册](guide.zh-Hans.md)

Choose **English** or **简体中文** at the top left of the project list or editor. Close any open dialog first. The initial language follows your Mac’s preferred language (Simplified Chinese for Chinese, otherwise English). ConField remembers your choice on this Mac, even after you quit. System file pickers may follow the macOS language.

Switching updates the menus, built-in templates and source locations. Search for a tool in either language. New sample projects and outlines use the selected language. Your writing, notes, filenames, custom templates and earlier samples do not change. Select a language before exporting to set the language of generated footnote labels.

**Moving from 1.4?** Quit the previous app and back up its entire workspace. ConField 1.5 uses a separate folder and does not migrate older projects. An empty desk does not mean the old files have been deleted. Keep the previous app to reopen those projects.

## Read before starting a project

1. On **My desk**, use **Import PDFs or references** or drag files from Finder. ConField accepts individual local files, not folders or links. The import review supports up to 100 files. Use UTF-8 for RIS, BibTeX and CSL-JSON bibliographies (8 MB and 1,500 records per batch).
2. A **Project source** is cited by location in a fieldwork footnote. A **New reference** creates a library record, often with a provisional filename as the title. Choose **Attach to an entry** to pair the PDF with a selected record, including one from the same batch. Check the edition, not just the title. Nothing is copied until you confirm.
3. Choose **Read**, select a reference and open it. Use **Text** for selectable PDF text. Verify excerpts against the original page and check printed page numbers against the actual edition. Scanned pages without a text layer are not searchable. In a small window, switch between **Source**, **Notes** and **Write**.
4. Choose **Save note**, then **Insert into draft**. Start a new independent draft or append to an existing one. A manually linked note can be inserted as **Text only**, or use **Note + citation** to select a location. A link on a note is not itself a citation.
5. On Home, resume a recent reading or an unfinished page note. Independent drafts share one set of fieldwork sources and personal reading drafts. Unfinished page notes in named projects stay in their own project. Saved library entries are shared, not private to a single project.

## Work with a bibliography

Use **Personal library** to create, edit, search or archive entries. Bibliography exchange supports BibTeX, RIS and CSL-JSON. Check the selected records before exporting. In a draft, choose **Insert citation** to search titles, authors, tags, text or source IDs. Matching PDF pages appear individually. Under **Cited**, select a previous location or choose another one.

Open **References** to preview the bibliography. The available styles are GB/T 7714-2025 numeric and note, APA 7 and Chicago 18 author-date. Review authors, editions, dates, quotations and venue requirements. Quotation reminders depend on the note type, not automatic detection. A project PDF can be linked to the library using a separate copy without altering earlier footnotes.

## Follow a citation in the sample

Choose **Open sample project** on the empty project list. In *Empty seats at noon*, the first paragraph connects a field observation to a table.

1. Select **M001 · Line 3**. Read the observation, then close the source window to return to the draft.
2. Select **M002 · Sheet 1 · B3**. The value is 5. It counts readers in their seats, not the number of seats available. The distinction is the starting point for the next research question.
3. Select a sentence and open **Research tools**. Search for **Find Counterexamples**. Choose **Clear all**, check one prompt, then select **Insert after selection**. Undo the insertion if you prefer to keep the question outside the draft.

![Sample project showing the editor, draft outline and linked sources](workspace.png)

## Set up a study

Choose **Home** to return to your desk. On a narrow screen, use **Toggle sidebar** at the top left. Create a project, enter a draft title and optionally add a research question. Choose the plus beside **Drafts** for a blank draft or a starting outline, such as **Literature review** or **Interview study**.

Use the pencil beside a project to rename it. Archiving removes the project from the active list without deleting its files or freeing disk space. Open **Archived** to restore it.

## Organize fieldwork by session

Choose **Import files** or drag files from Finder. ConField copies each original into the workspace. Allow enough disk space for the copies, especially for recordings.

For example, one visit might produce an interview, a video, a photograph and a count sheet. Enter the same **Session or case ID**, such as A02, for all four. Use **Source memo** for the date, provenance or restrictions on use. In **All sources**, select that session to see the files together.

| Source | How to locate evidence |
| --- | --- |
| PDF | Enter a page number and choose **Go**. The first physical page of the PDF is page 1, even if its printed number differs. |
| Word (.docx) | Select a paragraph. **Create draft** copies paragraph text, not the original layout, images, table structure, footnotes, comments or tracked changes. |
| Plain text and Markdown (.txt, .md) | Select a line. To revise the text without altering the source, choose **Create draft**. |
| Spreadsheets (.xlsx, .xls, .csv, .tsv) | Select a sheet and cell. Sheet numbers follow workbook order. Blank cells stay blank. Formula results come from cached values, not recalculation. |
| Audio (.wav, .mp3, .m4a, .aac, .aiff) and video (.mp4, .mov, .m4v) | Choose **Open player**, seek to a point, then choose **Use Current Time**. Enter an optional end time in HH:MM:SS. Locations use whole seconds. Playback starts at the selected point but does not stop at the end of the range. Supported codecs depend on macOS. |
| Images (.png, .jpg, .jpeg, .heic) | Inspect the preview. A marker refers to the image as a whole, not a selected region. |

Text, DOCX and spreadsheet previews have a 24 MiB file limit. Tables support up to 300 columns. Use **Show copy in Finder** for an imported file that cannot be previewed. ConField does not transcribe recordings or perform OCR on scanned pages.

![A session ID, source memo and saved location on a spreadsheet](field-notes.png)

## Capture notes and cite sources

- **New field note** creates a note that autosaves while you type. **Resume note** opens the unfinished note. Choose **Save as source** when the text is ready. Its line numbers remain stable because the saved source is read-only.
- **Add marker** saves an observation at the current page, line, cell or time. A source can have multiple markers. Select a marker to revisit it.
- **Insert citation** adds a reference at the cursor. Choose the source and location, then confirm. Select an existing citation in the draft and choose **Update citation** to change that occurrence.
- **Check citations** checks links within the project. Read the surrounding material yourself before deciding whether it supports a claim.

## Use the research tools

The 12 built-in tools include reading notes, source comparisons, interview planning, survey design, grant proposals, peer review responses and teaching prompts. They use local rules and templates. Select a passage to use it instead of the research question, where available. Review each section before inserting it.

To make a personal template, open **Research tools → New template**. Use `{question}` for the research question or selected text, and `{sources}` for selected source IDs. Separate sections with a blank line so you can insert them individually. Templates and favorites belong to the project.

## Save, restore and export

Each draft can hold up to 150,000 characters. ConField attempts to save about half a second after typing stops, or roughly every three seconds while you keep typing. Wait for **Draft saved** before shutting down. If saving fails, check disk space and permissions, retry or export a separate copy.

In the draft, press **Command + S** to save a version. In the page-note editor, the same shortcut saves the note. **Version history** keeps the latest 12 versions, including automatic snapshots taken about every five minutes during editing. Restoring a version creates another draft without overwriting the current one.

**Export** produces Word or Markdown with a bibliography of cited publications and notes for fieldwork locations. When restoring a draft with changed metadata, choose between the saved and current records. If two versions of one record occur together, check them before confirming separate bibliography entries.

The export checks cited file copies. Restore a missing copy or reimport it and replace the reference. Fieldwork notes use IDs and locations. Review the draft and bibliographic metadata yourself: filenames used as provisional titles can contain private information. Word export is not a live citation link back to ConField.

## Back up and protect your work

Choose **Workspace folder** to open `~/Library/Application Support/ConField/Beta-15/`. The workspace includes `ConField.sqlite`, source copies and any recovery files. Quit ConField before backing up the whole folder. Do not edit individual source copies in place.

ConField does not add application-level encryption. Autosave and local recovery copies are not independent backups. Before importing sensitive material, check consent, device access and your backup location. Never attach a real workspace, interview, unpublished manuscript or screenshot containing personal information to a public issue.
