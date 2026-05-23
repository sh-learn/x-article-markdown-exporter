# X Article Markdown Exporter

一个 Chrome MV3 扩展，用于把指定 X 用户的公开可见 Articles 导出为 Markdown 文件，并在本地生成汇总文件和 ZIP 包。

当前版本：`0.6.2`

## 功能

- 按用户名采集 X Articles，不采集普通帖子。
- 通过 X Web GraphQL 接口直接读取文章列表和正文。
- 每篇文章保存为独立 Markdown 文件。
- 同步生成 `README.md`、`articles.md` 和最终 ZIP。
- 采集过程中边读边写，已保存的 Markdown 不依赖最后 ZIP 是否生成成功。
- 不打开额外的 x.com 采集窗口。

## 安装

1. 下载或克隆本仓库到本地。
2. 打开 Chrome，进入 `chrome://extensions`。
3. 打开右上角「开发者模式」。
4. 点击「加载已解压的扩展程序」。
5. 选择本项目目录：`x-post-exporter-extension`。
6. 如果之后修改了代码，需要在 `chrome://extensions` 手动点击「重新加载」。

## 使用流程

1. 确认 Chrome 中已经登录 X，并且当前账号可以看到目标用户的文章。
2. 点击 Chrome 工具栏里的扩展图标。
3. 输入 X 用户名，例如 `snail_9106`。
4. 输入目标篇数，例如 `10`。
5. 点击「开始导出」。
6. 插件弹窗会切换到采集视图。
7. 点击「选择文件夹并开始」，选择本地保存目录。
8. 扩展会创建类似 `x-articles-{username}-{timestamp}` 的目录。
9. 采集完成后，在该目录中查看 Markdown 文件和 ZIP 包。

## 输出结构

```text
x-articles-{username}-{timestamp}/
├── README.md
├── articles.md
├── RUNNING.txt
├── DONE.txt
├── x-articles-{username}-{timestamp}.zip
└── articles/
    ├── 001-{article-id}.md
    ├── 002-{article-id}.md
    └── ...
```

单篇 Markdown 会包含 frontmatter：

```yaml
---
id: "2054027431640539395"
author: "snail_9106"
url: "https://x.com/snail_9106/article/2054027431640539395"
created_at: "2026-05-13T..."
source: "api-direct"
complete: true
---
```

## 当前实现

扩展使用 X Web 前端当前使用的私有 GraphQL operation：

- `UserByScreenName`：通过用户名解析用户 ID。
- `UserArticlesTweets`：读取该用户 Articles 时间线和文章正文。

请求使用当前 Chrome 登录态的 cookie，并读取 `ct0` cookie 设置 `x-csrf-token`。扩展不使用官方 X API，也不需要 X developer account 或 API key。

## 约束和限制

- 只支持当前登录账号可见的 X Articles。
- 不支持私密账号、已删除文章、被屏蔽内容、年龄限制内容或当前账号无权访问的内容。
- 不采集普通 posts/tweets，只采集 X Articles。
- X Web 的私有 GraphQL query id 和响应结构可能变化。如果 X 更新前端，本扩展可能需要同步更新 `collector.js` 中的 operation metadata 和解析逻辑。
- 当前版本直接在扩展弹窗/采集视图中运行长任务。采集期间请尽量保持该视图打开，不要手动关闭弹窗。
- Chrome 的 File System Access API 需要用户主动选择保存目录。扩展不能静默写入任意本地路径。
- 文章完整性主要依赖 X API 返回的 `plain_text` / article rich content 字段。扩展会过滤摘要、预览、媒体 ID、URL、用户资料等非正文字段，但 X 响应结构变化时仍可能需要调整解析。
- ZIP 是采集结束时根据已保存内容生成的副本；逐篇 Markdown 才是最可靠的实时保存结果。

## 权限说明

- `activeTab` / `tabs`：用于从当前 X 页面推断默认用户名。
- `cookies`：读取 X 的 `ct0` cookie，用于调用 X Web GraphQL 时带上 CSRF token。
- `host_permissions`：允许访问 `https://x.com/*` 和 `https://twitter.com/*`。

## 开发检查

本项目不依赖打包工具，所有文件可直接作为 unpacked extension 加载。

```bash
node --check popup.js
node --check collector.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'))"
```

## 致谢

感谢用户提供的参考项目：

- [prinsss/twitter-web-exporter](https://github.com/prinsss/twitter-web-exporter)

该项目的核心思路是从 X Web 已加载的接口响应中提取数据，而不是依赖不稳定的 DOM 文本。这个思路帮助本扩展从最初的页面文本抓取，调整为更可靠的 X Web API 数据读取。
