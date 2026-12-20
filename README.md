# ConField · 闻见

[Download for Apple silicon](https://github.com/sashimis/ConField/releases/download/v1.5.4-beta.1/ConField-v1.5.4-beta.1-macOS-arm64.zip) · [Release notes and checksums](https://github.com/sashimis/ConField/releases/tag/v1.5.4-beta.1) · [English guide](docs/guide.md) · [简体中文手册](docs/guide.zh-Hans.md) · [Report a problem or suggest a feature](https://github.com/sashimis/ConField/issues/new/choose)

ConField is a local workspace for reading, fieldwork and academic writing. Start with a paper, a reading note or a blank draft. You do not have to create a project or sign in.

**v1.5.4-beta.1 is a public test build.** It uses a new workspace. It does not automatically import, update or delete your 1.4 projects. Keep your existing app and back up the old workspace before switching. [Previous release](https://github.com/sashimis/ConField/releases/tag/v1.4.0-beta.3)

![ConField editor with a fictional field study](docs/workspace.png)

## Start with a paper

1. Unzip the download and open **ConField.app** on an Apple silicon Mac. Choose **English** or **简体中文** in the language menu.
2. Drag a PDF and an optional BibTeX, RIS or CSL-JSON file into the window. Check the destination and edition. Choose **Attach to an entry** to pair a PDF with a selected record instead of creating a second record.
3. Choose **Read** on your desk. Save a note at the page you are reading. A printed page number is separate from the physical position in the PDF.
4. Choose **Insert into draft** on a saved note. Create an independent draft or append to an existing draft. Use **References** to check the bibliography before exporting to Word or Markdown.

To explore without your own files, choose **Open sample project**. The fictional reading room study connects a field note to a spreadsheet cell. Project sources stay in footnotes; cited publications form the bibliography.

![A spreadsheet and a saved source marker](docs/field-notes.png)

## 使用简体中文

在左上角选择 **简体中文**。可以先读文献、保存页笔记，再写入独立文稿，不必先建项目。拖入 PDF 和题录文件时，请核对版次和附件去向。**新版工作区与 1.4 分开，不自动迁移旧资料。** 试用前请备份，建议从虚构示例开始。[简体中文手册](docs/guide.zh-Hans.md)

## Before you start

- **System:** Apple silicon, macOS 13 deployment target. Not every macOS version has been tested. The app is ad hoc signed and not notarized by Apple. macOS may block it. Source archives are not installers.
- **Data:** No external database, model or online account is required. The app uses `~/Library/Application Support/ConField/Beta-15/`. Quit before backing up the entire folder. There is no additional application-level encryption.
- **Limits:** Scans need an existing text layer for text search. There is no OCR, transcription, automatic citation verification or live connection to a reference manager. Check sources, editions, page numbers and style requirements yourself.
- **Feedback:** Use fictional examples only. Do not post interviews, student data, private paths or unpublished drafts. See [Contributing](CONTRIBUTING.md).

## Build from source

Use Apple silicon, Xcode Command Line Tools with a macOS 13 deployment target, Node.js 22 or later and npm. The initial dependency install requires internet access.

```sh
npm ci --ignore-scripts
npm run build
```

Open `build/ConField.app`. To run `npm test`, install Chrome and FFmpeg with an H.264 encoder. You can set `CHROME` and `FFMPEG` to the relevant executable paths. Tests use synthetic files, a separate QA app and an offline browser. Test data stays in `build/qa/`.

## License

Original ConField code is licensed under [Apache-2.0](LICENSE). Bundled software, citation styles and locales retain their own licenses. See [third-party terms and source information](THIRD_PARTY.md), [NOTICE](NOTICE) and the [changelog](CHANGELOG.md).
