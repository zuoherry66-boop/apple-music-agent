# 🍎 Apple Music Agent

> [English](./README.md) | **简体中文**

**零开发者账号成本的开源 Apple Music AI 管理助手** —— 包含 MCP Server、Agent Skill 与纯本地运行的 Manifest V3 浏览器插件，基于 Apple Music Web 内部接口（`amp-api.music.apple.com`）。

无需 \$99/年的 Apple Developer 账号，即可在 **Claude Desktop**、**Claude Code**、**Cursor**、**Antigravity** 等支持 MCP / Skills 的 AI Agent 中，用自然语言搜索曲库、管理歌单、标记喜爱、跨平台导歌、生成个性化推荐以及安全清理曲库。

---

> [!WARNING]
> **免责声明（Disclaimer）**：本项目仅供个人学习与自用效率提升。项目调用 Apple Music Web 端非官方接口（`amp-api.music.apple.com`），与 Apple Inc. 无任何隶属或官方合作关系，且接口可能随 Apple 调整而变动。所有登录凭证均严格保存在你的本地设备中，**切勿将本仓库的 Token 提取浏览器插件上传至 Chrome Web Store 或任何公开扩展商店**，仅建议本地开发者模式加载自用。

---

## 核心特性

* **零成本鉴权与自动区域识别**：直接复用你在 `music.apple.com` 的本地会话凭证（`Authorization` Bearer + `Music-User-Token`），自动探测账号 Storefront（`cn` / `us` / `jp` 等）。
* **14 个严格校验的 MCP 工具**：覆盖曲库搜索（关键词 + ISRC）、资料库/歌单读取、近期播放、建单加歌、星标喜爱/减少推荐、跨平台导歌预览与执行、以及防误删清理。
* **强制二次确认防误删**：`remove_from_playlist` 与 `remove_from_library` 内置 **Two-Step Confirmation** —— 默认 `confirm: false` 仅执行 Dry-Run 预览并签发 5 分钟有效、单次消费、与目标 ID 哈希绑定的 `confirmation_token`，用户明确确认后才可执行真实删除。
* **跨平台智能导歌**：支持解析 Spotify / 网易云音乐 / QQ 音乐的 CSV、JSON 或纯文本歌单；自动清洗营销后缀（如「官方 MV」「2023 Remastered」「抖音热歌」「电影主题曲」）；区分原版与 Live / Remix / 翻唱 / 伴奏版本；优先 ISRC 精确匹配并输出「高置信度 / 需人工确认 / 当前区无版权或未找到」三类结果。
* **纯本地 MV3 浏览器插件**：仅通过只读 `webRequest.onSendHeaders` 捕获请求头，零第三方外传；支持一键复制 `.env`、下载 `auth.json` 或本地 `127.0.0.1` 一次性配对同步。
* **开箱即用的 Agent Skill**：内置 [`skills/apple-music-manager/SKILL.md`](./skills/apple-music-manager/SKILL.md)，规范跨平台导歌、自然语言可播性校验推荐、安全曲库清理三大工作流。

---

## 架构简图

```mermaid
flowchart LR
    EXT["MV3 浏览器插件\n(本地捕获请求头)"] -.->|"复制 / 下载 / 127.0.0.1 配对同步"| AUTH["~/.config/apple-music-agent/auth.json"]
    SKILL["Agent Skill\n(SKILL.md)"] --> AGENT["AI Agent\n(Claude / Cursor / Antigravity)"]
    AGENT <-->|"MCP (stdio)"| MCP["@apple-music-agent/mcp-server"]
    MCP --> CORE["@apple-music-agent/core\n(客户端 / 清洗匹配 / 安全确认)"]
    AUTH --> CORE
    CORE <-->|"HTTPS"| AMP["amp-api.music.apple.com"]
```

更多时序图与已实测核对的 `amp-api` 接口清单见 [docs/architecture.md](./docs/architecture.md)。

---

## 5 分钟快速上手

### 1. 克隆并构建

需要 **Node.js >= 20**。

```bash
git clone https://github.com/zuoherry66-boop/apple-music-agent.git
cd apple-music-agent
npm install
npm run build
```

### 2. 配置 MCP 客户端并启动

将以下配置添加到 Claude Desktop / Cursor / Antigravity 的 MCP 配置文件中（替换绝对路径），然后重启客户端：

```json
{
  "mcpServers": {
    "apple-music": {
      "command": "node",
      "args": [
        "/ABSOLUTE/PATH/TO/apple-music-agent/packages/mcp-server/dist/index.js"
      ]
    }
  }
}
```

> MCP Server 启动后会自动在本地 `127.0.0.1:48123` 监听来自 Chrome 插件的安全同步请求（仅放行 `chrome-extension://` 来源，拦截普通网页；也可通过环境变量 `APPLE_MUSIC_DISABLE_LOCAL_SYNC=1` 关闭）。

### 3. 安装本地浏览器插件（零终端自动同步）

1. 在 Chrome 打开 `chrome://extensions`，开启右上角 **开发者模式**，点击 **加载已解压的扩展程序**，选择 `packages/chrome-extension/dist`。
2. 打开 [https://music.apple.com](https://music.apple.com) 并登录你的 Apple 账号，随便浏览一下资料库。
3. 插件自动捕获凭证并**静默同步**到 `~/.config/apple-music-agent/auth.json`（图标角标变绿 **`OK`**），无需任何终端命令或配对码！后续 Token 过期时只需再刷新一下 Apple Music 网页即可自动续期。
   *(若尚未启动 AI 客户端，也可以点插件里的 **Download auth.json** 或 **Copy .env** 手动配置，详见 [docs/auth-setup.md](./docs/auth-setup.md)。)*

### 4. 加载 Agent Skill（推荐）

将 `skills/apple-music-manager` 复制或软链接到你的 Agent Skill 目录（如 `~/.agents/skills/apple-music-manager`），AI 即可自动遵循导歌、推荐与防误删 SOP。

---

## 常见问题排查

* **提示 `AUTH_EXPIRED`（401 / 403）**：Web 登录凭证已过期，请重新打开 `https://music.apple.com` 刷新页面并通过插件重新同步即可，无需重启 MCP 服务。
* **提示 `RATE_LIMITED`（429）**：内置指数退避自动重试；导入超大歌单（200+ 首）建议分批每次 ~100 首。
* **部分歌曲显示 `unavailable_in_storefront`**：该曲目在你的 Apple Music 当前账号区域无播放版权（缺少 `playParams`）。
* **跨平台导歌格式参考**：请查看 [docs/playlist-migration.md](./docs/playlist-migration.md)。

---

## 开源协议

[MIT](./LICENSE)
