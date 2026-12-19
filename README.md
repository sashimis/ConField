# 闻见 ConField

[下载 Mac 测试版](https://github.com/sashimis/ConField/releases/download/v1.4.0-beta.1/ConField-v1.4.0-beta.1-macOS-arm64.zip) · [发行说明与校验值](https://github.com/sashimis/ConField/releases/tag/v1.4.0-beta.1) · [报告问题或提出建议](https://github.com/sashimis/ConField/issues/new/choose)

**面向人文社科研究者的本地科研工作台。** 在写作时点一条引文，回到观察笔记的一行、访谈录音的一段，或工作表里的一个单元格。

ConField is a local-first macOS workspace for field research and writing. Trace a citation back to a PDF page, a time range in an interview, a field note or a spreadsheet cell. No account or AI service is required. The interface is in Simplified Chinese.

“闻见”取听闻与观察之意。ConField 的 Con 取自 Confucius，Field 指研究者走入的田野。

![闻见 ConField 写作台，示例数据为虚构](docs/workspace.png)

## 开始试用

**V1.4 测试版 · Apple 芯片 Mac**。最低编译目标为 macOS 13，尚未在所有系统版本上验证。应用采用本机临时签名，未经 Apple 公证，其他设备可能无法直接启动。运行应用无需安装开发工具、模型或数据库。

1. 下载名称以 `macOS-arm64.zip` 结尾的测试包，解压后打开“闻见 ConField”。GitHub 自动生成的 Source code 压缩包不含应用。
2. 选择“打开示例项目”，在《午间的空座位》中点 M001 和 M002，分别查看观察记录和统计表。
3. 回到“全部项目”，新建自己的项目。导入材料时保留原件。将同一次观察的录音、视频、照片和笔记设为相同的场次代号，即可一起筛选。
4. 在正文选择“插入引文”，定位材料并确认。导出 Word 或 Markdown 前，应用会核对所引文件的副本。

[完整试用指南](docs/guide.zh-CN.md) · [版本说明](CHANGELOG.md) · [反馈与贡献](CONTRIBUTING.md)

![在工作表中标记位置并关联田野场次](docs/field-notes.png)

## 使用边界

- 文稿、笔记和材料副本保存在当前账户的 `~/Library/Application Support/ConField/Independent-14/`。应用不会自动上传。工作区没有额外的应用级加密，自动保存不能替代独立备份。
- DOCX 导入只提取正文段落。导出的脚注按材料编号定位，不生成正式的书目著录。工具采用本地规则和提纲，不自动转写、不判断证据是否支持论点。
- 请先用虚构材料试用。不要把真实田野材料、工作区、带姓名的截图或日志提交到公开仓库。

## 从源码构建

在 Apple 芯片 Mac 上使用支持 macOS 13 部署目标的 Xcode 命令行工具、Node.js 22 或更新版本及 npm。首次安装依赖需要网络。在源码根目录运行：

```sh
npm ci --ignore-scripts
npm run build
```

输出为 `build/闻见 ConField.app`。构建仅做本机签名。开发测试另需 FFmpeg 和 Google Chrome；可通过 `FFMPEG` 和 `CHROME` 指定可执行文件。运行 `npm test` 会生成虚构样例、启动独立的原生测试进程，并在离线浏览器中检查界面。测试数据位于 `build/qa/`，与日常工作区分开。

## 许可证

原创代码采用 [Apache-2.0](LICENSE)。第三方组件保留各自的许可证，见 [第三方说明](THIRD_PARTY.md) 和 [NOTICE](NOTICE)。
