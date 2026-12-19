# ConField

[Download for Apple silicon](https://github.com/sashimis/ConField/releases/download/v1.4.0-beta.3/ConField-v1.4.0-beta.3-macOS-arm64.zip) · [Release notes and checksums](https://github.com/sashimis/ConField/releases/tag/v1.4.0-beta.3) · [English guide](docs/guide.md) · [简体中文手册](docs/guide.zh-Hans.md) · [Report a problem or suggest a feature](https://github.com/sashimis/ConField/issues/new/choose)

ConField is a local-first research workspace for the humanities and social sciences. Write a draft alongside field notes, recordings, documents and tables. Select a citation to revisit a particular line in an interview, a time range in a recording or a cell in a spreadsheet.

The name combines **Con** from Confucius with **Field** from fieldwork.

![The ConField editor with a fictional reading room study and two linked sources](docs/workspace.png)

## Switch languages / 切换语言

Use the language menu next to the sidebar button to switch between **English** and **简体中文**. ConField remembers your choice on this Mac. Switching changes the interface and built-in prompts, not the text of an existing project.

点击左上角的语言菜单，选择 **简体中文** 或 **English**。文稿、笔记和材料名称保持原样。首次打开默认使用英文。

## Try the sample project

1. Download the file ending in `macOS-arm64.zip`, unzip it and open **ConField**. The GitHub source archives do not contain the app.
2. Choose **Open sample project**. In *Empty seats at noon*, select **M001** to read the observation at 12:35. Select **M002** to see the corresponding count in cell B3.
3. Return to **All projects** to start your own study. Import copies of your sources. Give a recording, photograph and note the same session ID to find them together later.
4. Place the cursor after a claim, choose **Insert citation**, and select a location in a source. Export the draft as a Word document with footnotes or as Markdown.

![A spreadsheet with a marker on cell B3 of the second sheet](docs/field-notes.png)

## Before you start

- **Public beta:** Apple silicon Macs only. The deployment target is macOS 13, but not every OS version has been tested. This build is ad hoc signed, not notarized by Apple. macOS may block it from opening.
- **Local storage:** No account, AI service, network connection or separate database is required to run the app. ConField saves projects in `~/Library/Application Support/ConField/Independent-14/`. It does not add its own encryption. Keep a separate backup.
- **Research boundaries:** The tools provide templates and reference checks, not transcription or an assessment of whether a source supports a claim. DOCX import extracts paragraph text. Citation IDs are project references, not formatted bibliographic entries.
- **Feedback:** Use fictional examples. Do not post real interviews, unpublished drafts, workspace files or personal details in public issues. See [Contributing](CONTRIBUTING.md).

## Build from source

Use an Apple silicon Mac with Xcode Command Line Tools that support a macOS 13 deployment target, Node.js 22 or later, and npm. Installing packages for the first time requires internet access. From the repository root:

```sh
npm ci --ignore-scripts
npm run build
```

The ad hoc signed app is written to `build/ConField.app`. To run the tests, install FFmpeg and Google Chrome, then run `npm test`. Set `FFMPEG` and `CHROME` if the executables are not in their default locations. Tests use synthetic files, a separate native app and an offline browser. Test data stays in `build/qa/`.

## License

ConField's original code is licensed under [Apache-2.0](LICENSE). Third-party components retain their own licenses. See [Third-party software](THIRD_PARTY.md), [NOTICE](NOTICE) and the [changelog](CHANGELOG.md).
