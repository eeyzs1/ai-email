# AI邮件生成器

> 免费在线 AI 邮件生成器 · 纯前端 · 自带 DeepSeek API key · 数据不经服务器
>
> 溯泠 AI 工作室 · Sulynn AI

一款基于大语言模型的在线邮件撰写工具，支持**商务邮件、求职邮件、感谢邮件、道歉邮件、催办邮件、邀请邮件**六大类型，每种类型对应专属提示词模板。采用纯前端架构，部署在 GitHub Pages 上，用户的 API key 与邮件请求直接从浏览器发往 DeepSeek 官方接口，不经过任何第三方服务器，最大程度保障沟通内容与商业信息安全。

## 功能特性

- **6 大邮件类型**，每种类型独立提示词模板
  - 商务邮件：合作洽谈、正式商务沟通
  - 求职邮件：附简历的求职信
  - 感谢邮件：面试后或合作后的致谢
  - 道歉邮件：延期或失误的真诚致歉
  - 催办邮件：礼貌但明确地催促进度
  - 邀请邮件：活动或会议邀请
- **主题 + 正文分别生成**：自动生成邮件主题与正文，分别展示，可单独复制
- **流式输出**：基于 SSE（Server-Sent Events），结果实时逐字呈现
- **4 种语气风格**：正式 / 友好 / 紧急（Urgent）/ 委婉
- **主题可选**：可自填邮件主题，留空则由 AI 自动生成
- **三种复制方式**：单独复制主题、单独复制正文、一键复制完整邮件
- **安全私密**：API key 保存在浏览器 localStorage，请求直连 DeepSeek，无后端
- **深浅色模式**：跟随系统或手动切换，记忆用户偏好
- **移动端适配**：响应式设计，手机也能流畅使用
- **字数统计**：正文实时显示字数
- **SEO 友好**：含完整 meta 标签、结构化数据（JSON-LD）、FAQ Schema
- **零依赖部署**：纯静态文件，无需构建，加载快

## 使用方法

1. 前往 [platform.deepseek.com](https://platform.deepseek.com) 注册账号，在 **API Keys** 页面创建一个 API key（新用户有免费额度）。
2. 打开本工具，将 API key 粘贴到输入框，工具会自动保存到浏览器本地，下次访问无需重复输入。
3. 选择邮件类型：商务邮件、求职邮件、感谢邮件、道歉邮件、催办邮件或邀请邮件。
4. 填写收件人（如张总、HR、客户王经理），选择语气风格（正式/友好/紧急/委婉）。
5. 可选填邮件主题，留空则由 AI 自动生成合适的主题。
6. 在核心内容中说明邮件要表达什么，包括目的、关键事实、时间节点、你的诉求等。
7. 点击「生成邮件」，邮件主题与正文将以流式方式实时输出到结果区。
8. 完成后可单独复制主题或正文，也可点击「复制完整邮件」一键复制全部内容。

> 提示：核心内容写得越具体，生成邮件越贴合需求。例如写明时间节点、关键数据和明确诉求，比只写「想约个会议」效果好得多。

## 技术栈

- HTML5 / CSS3 / 原生 JavaScript（无框架，零构建）
- Tailwind CSS（CDN 引入，基础样式）
- DeepSeek API（deepseek-chat 模型，stream 流式输出）
- 浏览器原生 fetch + ReadableStream 解析 SSE
- localStorage 持久化 API key 与主题偏好
- CSS 变量 + `class` 模式实现深浅色主题
- JSON-LD 结构化数据（SEO）

## 目录结构

```
ai-email/
├── index.html      # 单页应用主文件（含 SEO meta、布局、SEO 内容区）
├── app.js          # 核心逻辑（API 调用、流式解析、主题/正文拆分、复制、toast、主题切换）
├── style.css       # 自定义样式（青蓝绿渐变、深浅色、响应式、动画）
└── README.md       # 本文档
```

## 部署方法

### 方式一：GitHub Pages（推荐）

1. Fork 或创建一个 GitHub 仓库（例如 `ai-email`）。
2. 将 `index.html`、`app.js`、`style.css` 上传到仓库根目录（或 `docs/` 目录）。
3. 进入仓库 **Settings → Pages**。
4. 在 **Source** 选择分支（如 `main`），文件夹选 `/root`（或 `/docs`），保存。
5. 等待约 1 分钟，访问 `https://你的用户名.github.io/ai-email/` 即可。

本工具的 canonical 与 og:url 指向：`https://eeyzs1.github.io/ai-email/`

### 方式二：本地预览

直接用浏览器打开 `index.html` 即可使用。注意：流式输出与剪贴板 API 在 `file://` 协议下可能受限，建议用本地服务器预览：

```bash
# Python 3
python -m http.server 8000
# 然后访问 http://localhost:8000/
```

### 方式三：任意静态托管

Netlify、Vercel、Cloudflare Pages、阿里云 OSS、腾讯云 COS 等任意静态托管平台均可部署，无需配置构建命令。

## DeepSeek API 说明

本工具调用 DeepSeek 的 chat completions 接口：

```
POST https://api.deepseek.com/v1/chat/completions
Headers: Authorization: Bearer {api_key}
Body: { "model": "deepseek-chat", "messages": [...], "stream": true }
```

- 不同邮件类型对应不同的 system prompt，由 `TYPE_PROMPT_BUILDERS` 构造。
- 约定模型输出格式为：第一行 `主题：xxx`，空行，`正文：`，随后是正文内容。
- user prompt 中组合了收件人、主题（可选）、核心内容、语气风格。
- 前端通过正则解析「主题：」与「正文：」标记，分别渲染主题与正文，并支持流式增量解析。
- 流式响应遵循 OpenAI 兼容格式，每行以 `data: ` 前缀返回 JSON，末尾以 `data: [DONE]` 结束。
- 支持中断：用户可随时点击「停止」中止生成（AbortController），已生成部分会保留。

## 错误处理

工具内置常见错误处理：

- 401：API key 无效或已过期
- 402：账户余额不足
- 429：请求过于频繁
- 网络错误 / CORS：提示检查网络
- 所有提示均通过 toast 显示，不使用 alert

## 隐私说明

- 本工具为纯前端静态页面，**无后端服务器**。
- API key 仅保存在你浏览器的 localStorage 中，不上传任何服务器。
- 邮件请求直接从你的浏览器发往 DeepSeek 官方接口（api.deepseek.com）。
- 主题偏好同样保存在 localStorage。
- 清除浏览器数据即可清除本地保存的 API key 与偏好。

## 相关工具

- [AI论文降重工具](https://eeyzs1.github.io/paper-rewriter/) — 三种模式降低论文重复率
- [溯泠 AI 工具室](https://eeyzs1.github.io/ai-nav/) — 精选 AI 工具导航
- [AI文案生成器](https://eeyzs1.github.io/ai-copywriter/) — 6大类型营销文案生成
- [AI简历优化器](https://eeyzs1.github.io/ai-resume/) — 智能简历优化
- [AI周报生成器](https://eeyzs1.github.io/ai-weekly/) — 工作周报自动生成

## 免责声明

本工具仅供学习研究使用。AI 生成的邮件可自由使用，但发送前请根据实际场景与收件人关系做适当微调，确保信息准确、符合商务礼仪与相关法规。

## 版权

© 2026 溯泠 AI 工作室 (Sulynn AI)
