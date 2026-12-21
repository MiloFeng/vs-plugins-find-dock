# FindDock Privacy Notice / 隐私说明

## English

Inside a trusted local workspace, FindDock reads local UTF-8 files and unsaved text of open workspace documents within the user-selected scope solely to perform search, context preview, and source navigation. Searches may include hidden files; unsaved open documents are evaluated separately, so ignore rules should not be treated as an access-control boundary.

FindDock prefers VS Code's bundled `ripgrep` binary on your local machine. Search terms are passed as local command-line arguments to that process (which may be visible to local process monitors or audit tools with sufficient OS privileges). When `ripgrep` cannot be located, FindDock falls back to VS Code's workspace file enumeration. Pinned search tabs are stored only in memory and cleared when the window reloads or workspace folders change.

This extension includes no telemetry, analytics, or ads, and does not transmit search queries, file paths, or source code to external services. This notice covers FindDock itself and does not cover VS Code, your OS, other extensions, or content you choose to share publicly. Use fictional data before taking screenshots or recording demos.

---

## 简体中文

在受信任的本地项目中，FindDock 仅在用户指定的范围内读取本地 UTF-8 文件及项目内已打开但未保存的文本，用于完成查找、上下文预览与源码跳转。搜索可能涉及隐藏文件；未保存的打开文档会单独参与筛选，请勿将忽略规则当作访问控制边界。

搜索优先调用本机 VS Code 随附的 `ripgrep`，查询词会作为本地进程命令行参数传入（具备相应系统权限的本机进程监控或审计工具可能可见）。无法定位该程序时，扩展通过 VS Code 枚举工作区文件。固定查询标签仅在内存中维护，重载窗口或变更工作区文件夹列表后清空。

本版本未集成遥测或广告，未实现向外部服务上传查询词、路径或源码的功能。以上说明仅涵盖 FindDock 自身，不涵盖 VS Code、操作系统、其他扩展或用户主动提交的公开反馈。截屏、录屏或反馈问题前请使用虚构数据，避免暴露真实路径与代码。
