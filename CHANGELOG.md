# Changelog / 更新日志

## 1.0.1

### English
- Fixed live search so results update as soon as you confirm a Chinese input method candidate, without an extra keystroke.

### 简体中文
- 修复中文输入法选词后搜索结果未自动更新的问题，无需再按空格或删除键。

## 1.0.0

### English
- First stable **1.0.0** Marketplace release built on the audited runtime baseline.
- Full **English & Simplified Chinese** bilingual Marketplace README with language jump links, step-by-step workflow, and complete Keyboard Shortcuts & `keybindings.json` customization guide.
- Updated bilingual `CHANGELOG.md`, `SUPPORT.md`, `PRIVACY.md`, and Marketplace metadata under MIT License.

### 简体中文
- 基于终审放行运行时基线发布首个 **1.0.0** 正式版本。
- 全面升级为 **English / 简体中文双语说明**，包含顶部语言跳转、分步操作指南、命令与面板内快捷键速查表，以及图形界面与 `keybindings.json` 改绑/解绑配置示例。
- 同步完善双语更新日志、支持说明、隐私说明与 MIT 许可交付清单。

## 0.1.2

- **EN**: Fixed duplicate or mispositioned pinned hits when undoing consecutive multi-line or merged character deletions; discarded stale async preview/jump reads when files change mid-operation.
- **中文**：修复连续删除多行、逐字删除后合并撤销时固定结果可能重复或错位的问题；预览或跳转期间文件发生变更时丢弃过期读取结果，避免旧内容覆盖当前匹配状态。

## 0.1.1

- **EN**: Fixed literal search with curly braces, symlink workspace/directory validation, duplicate entries after undoing full-line deletion, and live search recovery after zero matches; ignored incomplete Webview messages.
- **中文**：修复含花括号的代码查找、软链接工作区与目录校验、整行删除撤销后的重复项，以及实时结果归零后的恢复问题；忽略不完整的界面消息并保留当前视图。

## 0.1.0

- **EN**: Initial preview supporting project and directory search, file masks, inline syntax-highlighted context preview, multi-tab bottom dock, and invalid-match tracking.
- **中文**：首次本地试用。支持项目和目录查找、文件掩码、上下文预览、底部多标签结果和无效匹配提示。
