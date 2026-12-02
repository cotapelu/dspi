# lazydsh

[![CI](https://github.com/cotapelu/lazydsh/actions/workflows/ci.yml/badge.svg)](https://github.com/cotapelu/lazydsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/lazydsh)](https://www.npmjs.com/package/lazydsh)

[English](README.md) | [日本語](README.ja.md) | 简体中文

A lazier terminal UI for DeepSeek Harness.

![demo](assets/demo.png)

## 简介

lazydsh 是一个以 [DeepSeek Harness](https://deepseek.com/en/harness/) 作为后端的 TUI 客户端。它仅包含在 TUI 中操作 DeepSeek Harness 所需的最小功能，与其他 DSH TUI 客户端相比运行更加轻量。

lazydsh **不是** DSH 插件：它在自己的进程内启动 DSH 配置文件，因此无需安装完整的 DSH 即可在纯 Node 上运行，也不会与宿主版本耦合。

## 特性

### 轻量且高速

- **冷启动约 122 ms** — 外壳在 101 行的 DSH 配置文件加载完成前即可绘制；仅 14 个 TUI 必需的服务为即时加载（33 个插件行为延迟加载）
- **空闲约 2 ms / 流式约 5 ms 帧** — 按组件渲染缓存、增量语法高亮、冻结已完成的 Markdown 块
- **内存 < 100 MB** — 事件溯源会话、大输出的可视化截断

### 独立运行且供应商无关

除 DeepSeek 外，还内置支持 pi-ai 的所有供应商（OpenAI、Anthropic、Google、OpenCode……），以及免密钥的免费通道（`ofm-kilo`、`ofm-opencode`）。凭据保存在 DSH 的存储中，从不放在 TUI 里。

### 交互模式

| 功能       | 状态                                                                                  |
| ---------- | ------------------------------------------------------------------------------------- |
| 布局       | ✅ Header / Transcript / Pending / Status / Widgets / Editor / Footer                 |
| 页脚       | ✅ Token、缓存命中率、上下文占用、模型 + 思考、git 分支、供应商数量、扩展状态         |
| 消息       | ✅ Markdown、推理实时流、思考显示切换、OSC 133 zones、停止原因                        |
| 状态行     | ✅ Working / Retry（倒计时）/ Compaction / Idle — 跟随 DSH 会话事件                   |
| 模型选择器 | ✅ 全供应商模糊搜索、scoped/all、当前标记、保存默认、连接测试                         |
| 会话选择器 | ✅ 模糊搜索、scope/sort/name/path 切换、多选删除（空格）、归档/重命名                 |
| 主题       | ✅ 语义化 token、实时重载、`default`/`light` 调色板、选择持久化                       |
| 按键绑定   | ✅ 40 个动作可配置、热重载、平台相关默认值                                            |
| 工具行     | ✅ 参数、差异和输出在一行内展开（与审批面板共用引擎）                                 |
| 备用屏幕   | ✅ transcript 搜索（`Ctrl+Shift+F`）、选择复制、URL 点击、鼠标滚动                    |
| 登录       | ✅ OAuth（设备码）与 API key 流程（TUI 与 CLI 共用同一认证路径）                      |
| 设置       | ✅ `/settings` — 持久化退出确认、mermaid 模式、图片设置                               |
| bash 模式  | ✅ `!cmd` / `!!cmd` — 通过 DSH 执行器运行本地 shell，可展开输出卡片，回合进行中也可用 |

## 安装

需要 Node.js 24.9.0 或更高版本。

```sh
# 安装最新版（无需 npm）
curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash

# 或安装指定版本
curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash -s v0.2.40
```

从 GitHub Releases 下载预构建的 `dist.tar.gz` 并安装到 `~/.local/bin/lazydsh`。

> **注意**：若 PATH 中没有 `~/.local/bin`，请添加：
> ```sh
export PATH="$PATH:$HOME/.local/bin"
> ```

## 用法

```sh
lazydsh                     # 交互式 TUI
lazydsh ask [prompt]        # 单次非交互请求（支持 stdin）
lazydsh resume [session-id] # 继续已保存的会话
lazydsh login [provider]    # 通过 OAuth 或 API key 登录
lazydsh logout [provider]   # 删除已保存的供应商凭据
lazydsh upgrade             # 自我更新
```

参数：`--provider`、`--model`、`--effort`、`--permission`、`--cwd`、`--home`、
`--resume`、`--patch`、`--list`、`-v/--version`、`-h/--help`。

## 按键绑定

在 `~/.config/lazydsh/keybindings.json` 中配置（热重载）。部分动作默认未绑定：

| 动作         | 默认值                         | 说明                                       |
| ------------ | ------------------------------ | ------------------------------------------ |
| 中断 / 取消  | `Esc`                          | 取消正在运行的回合，关闭面板               |
| 清空 / 退出  | `Ctrl+C`                       | 清空草稿 → 中断回合 → 强制退出；空闲时退出 |
| 退出         | `Ctrl+D`                       | 编辑器为空时退出（开启退出确认则先询问）   |
| 挂起         | `Ctrl+Z`                       | 挂到后台；`fg` 恢复                        |
| 模型选择器   | `Ctrl+L`                       | 打开模型选择器                             |
| 循环切换模型 | `Ctrl+P` / `Shift+Ctrl+P`      | 下一个 / 上一个已登录供应商                |
| 保存为默认   | `Ctrl+Enter`（选择器内）       | 持久化为启动默认值                         |
| 测试连接     | `Ctrl+T`（模型选择器内）       | 选择前探测供应商/模型                      |
| 排队跟进消息 | `Alt+Enter`                    | 将当前草稿加入队列                         |
| 取回排队消息 | `Alt+Up`                       | 把排队消息拉回编辑器                       |
| 展开工具     | `Ctrl+O`                       | 切换工具行展开                             |
| 思考显示切换 | `Ctrl+T`                       | 显示/隐藏推理块（与选择器内测试连接冲突）  |
| 循环思考等级 | `Shift+Tab`                    | 循环推理 effort                            |
| 思考选择器   | _（未绑定）_                   | 可视化 effort 选择器（也可用 `/effort`）   |
| 保存思考等级 | `Ctrl+S`（effort 选择器内）    | 为当前路由持久化 effort                    |
| 外部编辑器   | `Ctrl+G`                       | 用 `$EDITOR` 打开当前文本                  |
| 复制消息     | `Ctrl+X`                       | 复制最后一条助手消息                       |
| 粘贴图片     | `Ctrl+V`                       | 从剪贴板粘贴                               |
| 新会话       | _（未绑定）_                   | 开始新会话（也可用 `/new`）                |
| 恢复会话     | _（未绑定）_                   | 会话选择器（也可用 `/resume`）             |
| 会话树       | _（未绑定）_                   | 会话树（也可用 `/tree`）                   |
| 归档会话     | `Ctrl+Backspace`（编辑器为空） | 归档选择器                                 |
| 多选删除     | `Shift+Ctrl+D`（选择器内）     | 归档所有空格选中的会话                     |

会话选择器：`↑/↓` 移动 · `Enter` 恢复 · `Esc` 返回 · `空格` 多选 ·
`Ctrl+D` 归档 · `Ctrl+R` 重命名 · `Tab` 范围 · `Ctrl+Shift+S` 排序 ·
`Ctrl+N` 仅命名 · `Ctrl+P` 路径。

## 命令

| 命令                                           | 说明                                |
| ---------------------------------------------- | ----------------------------------- |
| `/clear`                                       | 清空 transcript 并开始新会话        |
| `/new`                                         | 开始新会话，保留 transcript         |
| `/resume`                                      | 选择要继续的会话                    |
| `/cd`                                          | 选择工作目录                        |
| `/permission [preset]`                         | 查看/选择权限预设                   |
| `/model`                                       | 选择供应商和模型                    |
| `/login [provider]` / `/logout [provider]`     | 凭据管理                            |
| `/file <path> \| clear`                        | 附加文件/图片或清除附件             |
| `/effort [level]`                              | 推理 effort 选择器（Ctrl+S 存默认） |
| `/name` / `/rename [title]`                    | 重命名会话                          |
| `/fork` / `/clone`                             | 从已完成回合分叉 / 从最新回合克隆   |
| `/archive` `/restore` `/pin` `/unpin`          | 会话管理选择器                      |
| `/ps` `/stop`                                  | 后台任务                            |
| `/session` `/status`                           | 会话 ID / 模型、用量、限额          |
| `/compact`                                     | 总结历史（DSH 原生）                |
| `/plan [off\|message]`                         | 计划模式（DSH 原生）                |
| `/goal …`                                      | 会话目标（DSH 原生）                |
| `/feedback <text>`                             | 发送质量反馈（DSH 原生）            |
| `/export [path.zip]`                           | 导出会话为 ZIP（DSH 原生）          |
| `/dsh <cmd>`                                   | 运行 DSH 原生命令                   |
| `/settings` `/scoped-models` `/config` `/tree` | 面板                                |
| `/trust` `/import` `/reload` `/changelog`      | 面板                                |
| `/bug` `/share` `/copy` `/hotkeys` `/debug`    | 工具                                |
| `/quit`                                        | 退出 lazydsh                        |

未知的 `/命令` 会转交 DSH 的原生命令注册表（配置文件插件可添加更多）。

## 主题

语义化 token、实时重载，选择持久化于 `~/.config/lazydsh/theme.json`。内置调色板：**default** 与 **light**。

- `/settings` → Appearance → Theme — 带实时预览的选择器
- 选择器中的 **auto (follow terminal)** 行会持久化 `<light>/<dark>` 配对 — 目前为桩实现（见已知限制）

## 工具行

每次工具调用渲染为一个可展开的行：工具参数、生成的差异以及输出预览 — 与审批面板共用同一个引擎（`detail.ts`），审批时看到的就是所显示的。点击行或按 `Ctrl+O` 展开。

## 状态行

| 状态       | 指示器                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| Working    | 旋转图标 + 消息（取消中为 `Stopping`，推理中为 `Thinking`）             |
| Retry      | `Retrying (attempt/max) in Ns…` 带实时倒计时 — 来自 DSH 的 `llm/retry`  |
| Compaction | `Compacting context…` / `Auto-compacting…` — 来自 DSH 的 `compaction/*` |
| Idle       | `Ready · N queued`                                                      |

## 扩展小组件

小组件可注册在编辑器上方或下方，并可在页脚发布一行状态：

```typescript
widgetRegistry.register({
  id: 'my-widget',
  position: 'above',
  priority: 10,
  component,
  status: () => 'ready', // 可选的页脚状态
  handleShortcut: (data) => false, // 可选的按键钩子
});
```

## 配置文件

| 文件                                 | 用途                                    |
| ------------------------------------ | --------------------------------------- |
| `~/.config/lazydsh/keybindings.json` | 自定义按键绑定（热重载）                |
| `~/.config/lazydsh/theme.json`       | 选中的主题（`{"theme":"light"}` 等）    |
| `~/.config/lazydsh/settings.json`    | UI 偏好（`confirmExit`、mermaid、图片） |
| `$DSH_HOME/lazydsh-model.json`       | 上次的供应商/模型/effort                |
| `$DSH_HOME/cache/lazydsh/tui.log`    | 捕获的控制台输出                        |

## 供应商

DeepSeek 为默认路由。`lazydsh --list` 打印准确的目录，覆盖所有 pi-ai 供应商及自定义路由：

| 路由                                                                                          | ID                              | 认证方式               |
| --------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------- |
| DeepSeek                                                                                      | `deepseek-official`, `deepseek` | API 密钥               |
| Kilo Gateway                                                                                  | `kilo`                          | API 密钥               |
| OFM Kilo Free                                                                                 | `ofm-kilo`                      | 无（免密钥免费池）     |
| OFM OpenCode Free                                                                             | `ofm-opencode`                  | 无（免密钥免费池）     |
| OpenAI / Codex                                                                                | `openai`, `openai-codex`        | API 密钥 / OAuth       |
| Anthropic                                                                                     | `anthropic`                     | API 密钥、OAuth        |
| Google（+Vertex）                                                                             | `google`, `google-vertex`       | API 密钥               |
| OpenCode Go/Zen                                                                               | `opencode-go`, `opencode`       | API 密钥               |
| OpenRouter、Radius、xAI、Meta、Mistral、Moonshot、Z.AI、Qwen、Xiaomi、Kimi、NVIDIA、MiniMax…… | 见 `--list`                     | API 密钥（部分 OAuth） |

两个免费通道使用第三方免费层：其提示词可能被上游供应商记录用于改进服务，且 OpenCode 通道按会话/IP 计量 — 首次出现时会显示一次性通知。

## 架构

`src/` 中共 168 个 TypeScript 文件，分为三层加两个根契约：

```
src/
├── cli.ts, plugin.ts                    # 装配：CLI → 启动 → 应用插件（根目录 4 个文件）
├── runtime/contract.ts, runtime-events.ts   # 契约（仅类型 / 事件联合）
├── runtime/ (60)                        # DSH 桥接 + 两阶段启动 + 自定义供应商
│   └── custom-providers/ofm-provider/   # 免费通道传输移植（部分未挂载）
├── interactive-mode/ (101)              # TUI
│   ├── ui.ts（953 行）+ 8 个抽取出的 ui-*.ts 模块
│   ├── components/ (37) · theme/ · utils/ (5)
└── utils/ (3)                           # 共享纯函数助手
```

`interactive-mode/` 可以导入契约、`utils/` 和 `runtime/`；`runtime/` 从不导入 TUI（由 ESLint `no-restricted-imports` 强制）。完整地图：`CAUTRUC.md`。架构：`ARCH.md`。已知问题：`AUDIT.md`。

## 开发

```bash
npm run check    # 格式化 + lint + 类型检查（必须零警告）
npm test         # 201 个测试，52 个文件
npm run build    # vite-plus 打包 → dist/
node dist/cli.mjs --version
```

文档：`AGENTS.md`（模式）· `ARCH.md`（架构）· `CAUTRUC.md`（文件地图）·
`TODO.md`（待办）· `AUDIT.md`（已验证的发现）。

## bash 模式

行首加 `!` 即可通过 DSH 的 shell 本地运行（应用配置文件的沙箱策略）；`!!` 则不把输出带入对话：

```
!cargo build          # 运行；输出随下一条提示词送出
!!curl -s api/health  # 运行；不向模型发送任何内容
```

每次运行渲染为可展开的卡片（已剥离 ANSI 的输出、退出码标签、输出被截断时的溢出路径），并在回合运行期间同样可用。

## 已知限制

权威列表见 `AUDIT.md`（v3）。要点：

- **UX：** 主题创建 UI；"auto (follow terminal)" 主题行为桩实现；用户主题目录（`themes/*.json`）有文档但未实现；`/scoped-models` 的选择仅对会话有效（未持久化、未接入循环切换）；`/tree` 仅显示行（不能跳转/分叉）；`/share` 返回占位 URL；config 编辑器面板只列出命名空间。
- **正确性（修复中，见 AUDIT.md P0）：** 付费 Kilo 路由丢失 Authorization 头；树/范围面板的按键绑定失效（`getKeybindings()` 与 `getAppKeybindings()` 之别）；`formatAge()` 显示 `0h`；页脚 git 生成无错误处理；每次发送提示词重复探测凭据；启动失败后提示词文本丢失。
- **死代码：** `src/` 约 25% 为经导入验证的死代码 — 主要是未挂载的 OFM pi-extension 移植（守卫、token-saver、链）、`ui_before_refactor.ts` 与 `config-selector.ts`。

## 许可证

[MIT](LICENSE)

## 致谢

本项目基于以下开源项目的代码构建（均采用 MIT 许可证）：

- [pi-mono](https://github.com) by Mario Zechner
- [oh-my-pi](https://github.com) by Can Bölük & Stencil Labs, Inc.
- [deepseek-harness (dsh)](https://github.com) by DeepSeek
- [lazydsh](https://github.com) by Yusuke Nakada
- [senpi](https://github.com) by Yeongyu Kim
- [dsh-our-free-model](https://github.com) by Ebony-Vinyl
- [oh-my-claudecode](https://github.com) by Yeachan Heo
