# FindDock

**Pin multiple file-search queries to the VS Code bottom panel — preview code in context, switch tabs freely, and track edited matches live.**

**在 VS Code 底部面板固定多组文件查找结果——实时预览上下文、多标签自由对照，并追踪编辑后的失效匹配。**

[English](#english) · [简体中文](#简体中文) · [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=MiloFeng.finddock) · [Support / 支持](SUPPORT.md) · [Changelog / 更新日志](CHANGELOG.md)

---

<a id="english"></a>

## English

### Overview

When refactoring a function or tracing a feature, you often need to inspect its definition, call sites, and related files side by side. **FindDock** lets you search with live inline preview, pin up to **10 separate result tabs** to the bottom panel, and keep editing your code while stale matches are automatically marked without losing your place.

> **UI Language Note**: Command titles and panel labels inside the extension UI are currently in Simplified Chinese (`在文件中查找`, `打开查找窗口`, `查找`).

### Key Features

- **Instant Search & Inline Code Preview** — Select a single-line identifier, launch FindDock, filter with file masks (`*.ts, *.vue`), Case Sensitive (`Cc`), or Whole Word (`W`), and preview surrounding lines with syntax highlighting before jumping.
- **Project & Directory Scope** — Search across all local workspace folders (`在项目`) or narrow down to a specific folder (`目录` or right-click any local folder in Explorer → **FindDock: 在目录中查找**).
- **Multi-Tab Bottom Dock (Up to 10 Tabs)** — Pin each query into its own tab in the bottom panel, organized in a collapsible folder/file tree on the left and a live code preview pane on the right.
- **Live Edit & Stale-Match Tracking** — Editing matched files updates match positions in real time. If an occurrence disappears, its slot stays visible and turns red (`无效`), Undo restores it automatically, and clicking **↻** refreshes the query to clear stale items and include new files.

### Step-by-Step Workflow

1. **Start a Search & Filter with File Masks**
   - Open a trusted local workspace in VS Code Desktop.
   - Optionally highlight a single-line symbol (e.g., `formatPrice`) and press `Cmd+Shift+F` (macOS) or `Ctrl+Shift+F` (Windows/Linux), or run **FindDock: 在文件中查找** from the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`).
   - Enable **文件掩码 (File Mask)** (such as `*.ts, *.vue`), toggle **Cc** (Case Sensitive) or **W** (Whole Word), or switch between **在项目 (Project)** and **目录 (Directory)**. Use `↑` / `↓` to preview and `Enter` / double-click to jump.

   ![FindDock Search Panel with File Mask and Inline Preview](assets/01-search-mask.png)

2. **Pin Queries to the Multi-Tab Bottom Dock**
   - Keep **在新标签打开 (Open in New Tab)** checked and click **打开查找窗口 (Open Find Dock)**, or press `Cmd+Enter` (macOS) / `Ctrl+Enter` (Windows/Linux).
   - Uncheck **在新标签打开** to replace the currently active tab. Click **＋** in the dock toolbar to add more queries (up to 10 tabs) and switch freely between them.

   ![FindDock Multi-Tab Bottom Panel with Folder Tree and Code Preview](assets/02-dock-tabs.png)

3. **Edit Code with Live Stale-Match Tracking**
   - Edit files normally: surviving matches shift automatically, while edited or removed occurrences stay in place and turn red (**无效**).
   - Undo restores previous valid match positions. Click **↻** to re-run the search, clear stale items, and pick up newly added files.

   ![FindDock Stale-Match Tracking Showing Red Invalid Indicator and Refresh](assets/03-invalid-refresh.png)

   *Screenshots rendered from a fictional demo project using FindDock's real UI.*

### Keyboard Shortcuts & Customization

> **Default Shortcut Notice**: `finddock.search` binds to `Cmd+Shift+F` (macOS) / `Ctrl+Shift+F` (Windows & Linux) when a trusted local workspace is open. Because this overlaps with VS Code's built-in **Search: Find in Files** (`workbench.action.findInFiles`), user keybindings or context rules may take precedence. You can customize or remove this shortcut at any time.

#### Method 1: Change or Remove via Keyboard Shortcuts UI

1. Open **Keyboard Shortcuts**: press `Cmd+K Cmd+S` (macOS) or `Ctrl+K Ctrl+S` (Windows/Linux), or open Command Palette → `Preferences: Open Keyboard Shortcuts`.
2. Type `@command:finddock.search` in the search box.
3. Double-click the row to assign a custom shortcut (for example, `Cmd+Alt+F` / `Ctrl+Alt+F`), **or** right-click → **Remove Keybinding** to keep VS Code's built-in search on `Cmd/Ctrl+Shift+F`.
4. You can also search `@command:finddock` to bind shortcuts for `finddock.show` and `finddock.directory`.

#### Method 2: Configure in `keybindings.json`

Open Command Palette → `Preferences: Open Keyboard Shortcuts (JSON)` and add one of the following snippets:

**Option A — Keep VS Code's built-in `Cmd/Ctrl+Shift+F` and rebind FindDock to `Cmd/Ctrl+Alt+F`:**

```json
[
  {
    "key": "cmd+shift+f",
    "command": "-finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "ctrl+shift+f",
    "command": "-finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "cmd+alt+f",
    "command": "finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "ctrl+alt+f",
    "command": "finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  }
]
```

**Option B — Also add shortcuts for Directory Search & Opening the Dock:**

```json
[
  {
    "key": "cmd+alt+d",
    "command": "finddock.directory",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "cmd+alt+j",
    "command": "finddock.show",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  }
]
```

#### Command & In-Panel Shortcut Reference

| Action | Command ID / Context | macOS | Windows / Linux |
| --- | --- | --- | --- |
| Find in Files | `finddock.search` | `Cmd+Shift+F` | `Ctrl+Shift+F` |
| Find in Directory | `finddock.directory` (Explorer folder right-click) | Unbound (customizable) | Unbound (customizable) |
| Focus FindDock Panel | `finddock.show` | Unbound (customizable) | Unbound (customizable) |
| Preview Previous / Next Match | Inside FindDock panel | `↑` / `↓` | `↑` / `↓` |
| Jump to Source | Inside FindDock panel | `Enter` / Double-click | `Enter` / Double-click |
| Pin Results to Bottom Dock | Inside Search panel | `Cmd+Enter` | `Ctrl+Enter` |
| Close Search Panel | Inside Search panel | `Esc` | `Esc` |

### Scope, Limits & Privacy

- **Environment**: VS Code Desktop `1.100.0+` (`1.x`) on trusted local folders only. Not supported in VS Code for the Web, virtual workspaces, or Restricted Mode.
- **Search Semantics**: Single-line literal text matching only (no regular expressions, multiline search, or find-and-replace). File masks match file basenames using `*` and `?`.
- **Bounds**: Reads local UTF-8 files (including unsaved dirty buffers in the workspace). Max **3 MiB** per file, **1,500** matches per query, **256** UTF-16 code units per search query, and **10** pinned tabs in memory (cleared on window reload or workspace folder change).
- **Search Engine**: Uses VS Code's bundled `ripgrep` when available (skipping `.git` and `node_modules` and respecting ripgrep ignore rules), falling back to VS Code workspace file enumeration otherwise.
- **Privacy**: Runs strictly locally and read-only. Does not modify project files, upload code/queries, or collect telemetry. Read the [privacy notice](PRIVACY.md).

### Development

Use Node.js 22 or later. Run `npm ci` and `npm test`, then press F5 in VS Code to launch the Extension Development Host. Set `FINDDOCK_RG` to the path of the ripgrep executable before testing to include the integration test. Run `npm run package` to build a VSIX in the project root.

### License

[MIT](LICENSE) © MiloFeng

---

<a id="简体中文"></a>

## 简体中文

### 简介

重构一个函数或排查一处逻辑时，往往需要同时对照它的定义、调用处和相关测试。**FindDock** 让你在搜索页即时预览代码上下文，并将最多 **10 组查询** 固定到 VS Code 底部多标签窗口中；边改代码边对照，失效匹配自动标红且支持撤销恢复。

### 核心功能

- **实时查找与代码预览**：选中单行文本即可自动带入查找框；支持文件掩码（如 `*.ts, *.vue`）、区分大小写（`Cc`）与全字匹配（`W`），在跳转前先看带语法着色的上下文。
- **项目与目录双范围**：支持在全部本地工作区目录（`在项目`）或指定文件夹（`目录` / 资源管理器右键本地目录 → **FindDock: 在目录中查找**）内搜索。
- **底部多标签查找窗口（最多 10 组）**：左侧按目录与文件树分组折叠，右侧实时显示所选代码的上下文预览，多组搜索结果互不覆盖、随时切换。
- **编辑联动与失效追踪**：编辑已命中文件时自动同步行号和位置；原匹配文本被删除或改写后保留占位并显示红字 **「无效」**，撤销编辑可恢复匹配，点击 **↻** 即可重新搜索并清理失效项、纳入新文件。

### 分步操作指南

1. **发起查找、掩码筛选与实时预览**
   - 在 VS Code 桌面版打开受信任的本地项目，选中一行关键词（例如 `formatPrice`）后按 `Cmd+Shift+F`（macOS）或 `Ctrl+Shift+F`（Windows / Linux），或运行命令 **FindDock: 在文件中查找**。
   - 勾选 **文件掩码** 输入规则（如 `*.ts, *.vue`，支持 `*`、`?` 及逗号/分号分隔多个掩码），按需开启 **Cc**（区分大小写）或 **W**（全字匹配），或切换为 **目录** 查找。按 `↑` / `↓` 预览，按 `Enter` 或双击跳转，按 `Esc` 关闭。

   ![FindDock 查找页：文件掩码、全字匹配与实时代码预览](assets/01-search-mask.png)

2. **固定到底部多标签查找窗口**
   - 保持左下角 **在新标签打开** 勾选，点击 **打开查找窗口**，或在搜索页按 `Cmd+Enter`（macOS）/ `Ctrl+Enter`（Windows / Linux）。
   - 取消勾选 **在新标签打开** 会替换当前选中标签。点击右上角 **＋** 可继续添加查询（最多 10 组），左侧按目录和文件树分组，右侧实时预览源码。

   ![FindDock 底部多标签查找窗口：目录文件树与右侧代码预览](assets/02-dock-tabs.png)

3. **边改代码边追踪失效匹配与刷新**
   - 修改代码时，未受影响的匹配自动更新行号；原匹配被改写或删除后，左侧原位置保留红字 **「无效」** 并在标题标出无效数量，方便核对修改进度。
   - 撤销编辑（`Cmd+Z` / `Ctrl+Z`）可恢复原匹配；点击右上角 **↻** 重新搜索以清理失效项并纳入新文件。

   ![FindDock 失效追踪：改写代码后原条目红字标记无效并支持刷新](assets/03-invalid-refresh.png)

   *以上截图均基于虚构示例项目，通过 FindDock 真实界面渲染，不包含任何真实仓库或个人数据。*

### 快捷键设置与冲突说明

> **默认快捷键提示**：FindDock 默认在「已打开受信任本地工作区且非 Web 环境」下将 `finddock.search` 绑定到 `Cmd+Shift+F`（macOS）或 `Ctrl+Shift+F`（Windows / Linux），该键位与 VS Code 内置搜索（`workbench.action.findInFiles`）重叠。若你想保留内置搜索，或改用其他按键，可按以下两种方式随时修改。

#### 方式一：在「键盘快捷方式」界面修改或解绑（推荐）

1. 打开 **键盘快捷方式**：macOS 按 `Cmd+K Cmd+S`，Windows / Linux 按 `Ctrl+K Ctrl+S`（或命令面板搜索 `首选项: 打开键盘快捷方式`）。
2. 在顶部搜索框输入 `@command:finddock.search`。
3. **改绑快捷键**：双击该行，按下你偏好的组合键（如 `Cmd+Alt+F` / `Ctrl+Alt+F`）并回车确认。
4. **恢复 VS Code 内置搜索**：右键该行选择 **删除键绑定**（此后仍可通过命令面板或自定义快捷键打开 FindDock）。
5. 如需为目录查找或打开底部窗口绑定快捷键，可搜索 `@command:finddock` 查看全部 3 个命令并单独绑定。

#### 方式二：通过 `keybindings.json` 精确配置

在命令面板运行 `首选项: 打开键盘快捷方式 (JSON)`，按需加入以下配置：

**示例 A — 保留 VS Code 内置 `Cmd/Ctrl+Shift+F`，将 FindDock 改绑为 `Cmd/Ctrl+Alt+F`：**

```json
[
  {
    "key": "cmd+shift+f",
    "command": "-finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "ctrl+shift+f",
    "command": "-finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "cmd+alt+f",
    "command": "finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "ctrl+alt+f",
    "command": "finddock.search",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  }
]
```

**示例 B — 同时为「在目录中查找」与「打开查找窗口」设置快捷键：**

```json
[
  {
    "key": "cmd+alt+d",
    "command": "finddock.directory",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  },
  {
    "key": "cmd+alt+j",
    "command": "finddock.show",
    "when": "workspaceFolderCount > 0 && isWorkspaceTrusted && !isWeb"
  }
]
```

#### 命令与面板内快捷键速查表

| 操作 | 命令 ID / 生效范围 | macOS | Windows / Linux |
| --- | --- | --- | --- |
| 在文件中查找 | `finddock.search` | `Cmd+Shift+F` | `Ctrl+Shift+F` |
| 在目录中查找 | `finddock.directory`（亦支持资源管理器目录右键） | 未预设（可自定义） | 未预设（可自定义） |
| 打开底部查找窗口 | `finddock.show` | 未预设（可自定义） | 未预设（可自定义） |
| 预览上一处 / 下一处匹配 | FindDock 面板内 | `↑` / `↓` | `↑` / `↓` |
| 跳转到源码位置 | FindDock 面板内 | `Enter` / 双击 | `Enter` / 双击 |
| 固定结果到底部查找窗口 | 搜索页内 | `Cmd+Enter` | `Ctrl+Enter` |
| 关闭搜索页 | 搜索页内 | `Esc` | `Esc` |

### 支持范围与隐私

- **运行环境**：适用于 VS Code `1.100.0` 及以上（1.x）桌面版、受信任的本地文件夹；不支持网页版（VS Code Web）、虚拟工作区或受限模式。
- **匹配规则**：仅支持单行字面量查找，不支持正则表达式、多行查找或替换；文件掩码按文件名匹配 `*` 与 `?`。
- **资源边界**：读取本地 UTF-8 文本及项目内已打开文件的未保存内容；单文件上限 **3 MiB**，单次最多 **1,500** 处匹配，关键词最多 **256** 个 UTF-16 代码单元；底部窗口最多保留 **10** 组内存标签（重载窗口或变更工作区文件夹列表后清空）。
- **搜索引擎**：优先使用 VS Code 随附的 `ripgrep` 筛选候选文件（自动跳过 `.git` 和 `node_modules` 并遵循其忽略规则）；无法定位时回退为工作区文件枚举。
- **隐私承诺**：所有搜索均在本机只读执行，不写入项目文件，不主动上传查询、路径或源码，未集成任何遥测。详见[隐私说明](PRIVACY.md)。

### 本地开发

使用 Node.js 22 或更高版本。依次运行 `npm ci` 和 `npm test`，然后在 VS Code 中按 F5 启动扩展开发宿主。要运行 ripgrep 集成用例，请在测试前将环境变量 `FINDDOCK_RG` 设为 ripgrep 可执行文件的路径。运行 `npm run package` 可在项目根目录生成 VSIX 安装包。

### 许可证

[MIT 许可证](LICENSE) © MiloFeng
