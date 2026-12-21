# FindDock Support / 支持说明

## English

Before reporting an issue, confirm that you have opened a **trusted local folder** in VS Code Desktop (`1.100.0+`) and try running **FindDock: 在文件中查找** from the Command Palette.

- **Shortcut opens VS Code's built-in Search instead of FindDock (or vice versa)?**
  Open **Keyboard Shortcuts** (`Cmd+K Cmd+S` / `Ctrl+K Ctrl+S`), search `@command:finddock.search`, and rebind or remove the default binding. See the Keyboard Shortcuts section in `README.md` for `keybindings.json` snippets.
- **Expected files do not appear in results?**
  Clear the **File Mask** field, verify whether the scope is set to **在项目 (Project)** or **目录 (Directory)**, check ignore rules / UTF-8 encoding / the 3 MiB per-file limit, and click **↻** to refresh.
- **A pinned match shows red `无效` (Invalid)?**
  The matched line was edited or removed after the search was pinned. Undo restores the previous match; click **↻** to re-search and remove stale entries.

For feedback or bug reports, post in the Marketplace Q&A with your VS Code version, OS, FindDock version, minimal reproduction steps, and expected behavior. Use fictional sample data only — never share private source code, credentials, absolute local paths, or tokens publicly.

---

## 简体中文

遇到问题时，请先确认已在 VS Code 桌面版（`1.100.0+`）打开**受信任的本地文件夹**，并尝试从命令面板运行 **FindDock: 在文件中查找**。

- **快捷键打开了内置搜索，或想保留 VS Code 内置搜索？**
  打开「键盘快捷方式」（`Cmd+K Cmd+S` / `Ctrl+K Ctrl+S`），搜索 `@command:finddock.search`，按需改绑或删除键绑定；也可以参考 `README.md` 中的 `keybindings.json` 配置示例。
- **找不到预期文件？**
  清空文件掩码，确认搜索范围是「在项目」还是「目录」，检查忽略规则、UTF-8 编码与单文件 3 MiB 大小限制，再点击 **↻** 重新搜索。
- **结果标为红字「无效」？**
  表示固定该查询后原位置的匹配文本已被修改或删除。撤销编辑可恢复原匹配，点击 **↻** 重新搜索会清理失效项并纳入新文件。

如需反馈，可在扩展市场页面的 Q&A 提供 VS Code 版本、操作系统、FindDock 版本、最小复现步骤与预期结果。请仅使用虚构示例数据，切勿在公开问答中提交私人源码、账号、绝对路径、客户信息或令牌。
