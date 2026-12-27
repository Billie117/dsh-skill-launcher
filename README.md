# DSH Skill Launcher · 技能启动器

一个面向 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 的第三方插件：在左侧边栏增加常驻的 **技能** 入口，实时列出当前工作区与 Agent 预设下可用的技能；点击任意技能即可在当前工作区新建会话并直接加载、执行它。

> 这是社区插件，不是 DeepSeek 官方组件。

## 功能

- **常驻侧栏入口**：在“插件”“自动化任务”所在的导航区显示 **技能 / Skills**。
- **当前上下文感知**：只列出当前会话所属工作区及 Agent 预设下真正可见、用户可调用的技能；`disable-model-invocation` 的技能同样可由用户在此手动调用，并显示“仅手动调用 / Manual invocation only”标记。
- **实时目录**：展示每个技能的名称、简介、文件路径与来源；技能注册表变化时自动刷新。页面可见时另有轮询与聚焦/可见性刷新兜底，不缓存副本。
- **一键启动**：点击某个技能后，在当前工作区创建（或复用空白）会话、沿用当前 Agent 预设，发送 `/<技能名>` 作为首条用户消息并切换到新会话。DSH 宿主的 pre-step 边界会识别该显式调用手势，把技能的完整说明注入这一轮。
- **零运行时依赖**：不需要构建，不下载额外 npm 包，不注册模型工具，也不发起任何远程网络请求。安装后只在点击技能时通过 DSH 自身的会话控制器产生一次正常的模型请求。

## 环境要求

- DSH `^0.4.0-rc.1`（声明在 `package.json` 的 `engines.dsh` 中）。
- 实际验证环境：DSH Desktop `0.4.0-rc.1`（Windows）。在该版本上完成了真实界面点击验证：选择 `dsh-doc` 后新建会话 `/dsh-doc` 并成功加载技能。
- 0.3.x 不在支持范围内：该版本没有 0.4 的工作区环境模型；插件已经按 0.4 的 Workspace Registry 与 Cordis 服务键迁移。

## 安装

### 方式一：让 DSH Agent 安装（推荐）

在 DSH 会话里发送：

```text
请用 plugin_manager 安装这个组合包：https://github.com/Billie117/dsh-skill-launcher
```

或直接给 pnpm 风格的 GitHub 简写：

```text
请用 plugin_manager 安装组合包：github:Billie117/dsh-skill-launcher
```

`plugin_manager install_bundle` 会完成安装并选中该组合包。安装后左侧导航应出现 **技能**。

### 方式二：在 DSH 插件页添加

打开左侧 **插件 → 添加插件**，填入仓库地址 `https://github.com/Billie117/dsh-skill-launcher`（或 `github:Billie117/dsh-skill-launcher`）并确认安装。

### 方式三：手动放入本地 profile（开发/离线）

```powershell
git clone https://github.com/Billie117/dsh-skill-launcher.git
```

然后通过 DSH 插件页或 `plugin_manager` 以本地目录方式安装该文件夹。不要直接把文件夹拷进 `node_modules` 冒充已安装依赖。

### 固定版本安装

每个发布版本都有 Git tag（例如 `v1.0.1`），可以安装固定 ref：

```text
请用 plugin_manager 安装组合包：github:Billie117/dsh-skill-launcher#v1.0.1
```

## 使用

1. 在左侧边栏点击 **技能**。
2. 页面顶部显示当前工作区名称、路径和可用技能数量。
3. 浏览技能卡片：
   - 名称
   - 简介
   - 来源（由技能提供方报告时）
   - `SKILL.md` 路径（由技能提供方报告时）
4. 点击任意卡片（或右侧的“在新会话中使用 →”）。DSH 将在当前工作区新建会话并把 `/技能名 ` 作为首条消息发送；随后自动进入新会话，模型会拿到该技能的完整指令。

页面右上角的 **刷新** 可立即重新读取技能目录。

## 数据与权限

- 技能数据只来自 DSH 自己的技能注册表（`ctx.skills.snapshot`）。插件不复制技能文件、不保存个人数据、不读取凭据。
- Host 半注册两个需要登录的只读精确路由：
  - `GET /api/dsh-skill-launcher/skills`：按 `cwd`（必须解析为已注册工作区）与 `preset` 返回 `ctx.skills` 的用户可调用技能投影。
  - `GET /api/dsh-skill-launcher/skills/events`：订阅宿主 `skills/change` 事件的 SSE 通知，不通过该通道传输技能正文。
- 当运行在无法访问自定义 Host 路由的桌面壳（例如 `file://` 页面）时，Client 半回退到 DSH 现有的 `skills/list` Remote，并继续用可见页轮询刷新。
- 点击技能只调用 DSH 的公开 Client API：`ctx.sessions.create`、`retain`、`SessionFace.beginSubmission/prompt` 以及 `ctx.uiWorkspace.openSession`。它不会绕过会话权限，也不会直接操作文件。

## 已知限制

- 桌面壳回退到 `skills/list` Remote 时，旧 Remote 返回的技能条目不含 `source` / `provider`，所以来源会显示为 **“未标注来源 / Source not reported”**；有路径的条目仍会显示路径。这是展示信息缺失，不影响列表或一键启动。
- 技能可见性取决于当前会话的工作区与 Agent 预设。切换预设后列表会重新查询。
- 若技能提供方不提供 `SKILL.md` 的实际路径（例如纯运行时注册的虚拟技能），卡片不会伪造路径。
- 已在一个干净的 DSH `0.4.0-rc.1` 上验证核心调用路径，但尚未在每个 DSH 0.4 预发布版本及所有操作系统组合上逐一实机测试。

## 开发与测试

仓库是自包含的纯 ESM JavaScript 插件，无 `dependencies` 或构建步骤。

```text
.
├── index.js            # Host 插件：认证的只读技能投影路由 + SSE 通知
├── client.js           # Client 插件：侧栏入口、技能页、会话启动
├── cordis.patch.yml    # DSH 组合包插入清单
├── locale/             # Plugin Manager 的中英文标题、描述
├── icon.svg            # 插件图标（原创）
├── tests/              # 离线回归测试
└── package.json
```

运行测试：

```powershell
npm test
# 或
node tests/host.test.mjs
node tests/client.test.cjs
```

测试用最小的 DSH Host/Client 替身覆盖：路由鉴权登记、工作区解析、未知工作区 403、作用域租约释放、技能过滤、SSE 变更广播、侧栏与主页面注册，以及点击后的 `create → retain → beginSubmission → prompt → openSession → release` 顺序。

### 兼容性记录

- **DSH 0.4 工作区模型**：Host 用 `workspaceRegistry.resolveByPath(requestedCwd)` 校验客户端传入的目录；不再读取版本 3 存储中已移除的 `Workspace.path`。Client 的 `workspaces.list` 展示值仍使用线上 `WorkspaceView.path`（默认环境主目录）。
- **Cordis 关联服务键**：Client 注入使用 `remote:skills`，属性访问保持 `ctx.remote.skills`。
- **会话发送**：通过 `SessionFace.beginSubmission({ mode: 'queue', text, attachments: [] })` 与 `SessionFace.prompt([...], 'queue', undefined, requestId)` 提交，遵守 DSH 的本地回显/入队语义。

## 许可证

[MIT](LICENSE) © 2026 Billie117

---

### English summary

**DSH Skill Launcher** adds a persistent **Skills** entry to the DeepSeek Harness sidebar. It lists the user-invocable skills available in the current workspace and agent preset, then starts a fresh session in that workspace and sends `/<skill-name>` as its first prompt when you click a skill. Requires DSH `^0.4.0-rc.1`. Install it through DSH's plugin manager using `github:Billie117/dsh-skill-launcher`. MIT licensed.
