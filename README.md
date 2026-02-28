# 三体 Wiki 独立搜索系统

## 架构概览

```
santi-search/
├── scripts/
│   └── build-index.js       ← 数据抓取脚本（Node.js）
└── public/
    ├── index.html            ← 搜索前端页面
    └── data/
        └── search-index.json ← 预构建搜索索引（由脚本生成）
```

## 技术方案

| 层级 | 方案 | 说明 |
|------|------|------|
| 数据 | 灰机wiki MediaWiki API | 抓取所有词条标题、摘要、分类 |
| 索引 | 预构建 JSON 静态文件 | 构建时生成，零运行时成本 |
| 搜索 | Fuse.js（CDN引入） | 浏览器端模糊搜索，支持中文 |
| 部署 | 纯静态 HTML | 可直接嵌入灰机wiki首页或独立部署 |

**优点：零服务器、零运维、搜索响应 < 50ms（本地索引）**

---

## 快速开始

### 1. 生成搜索索引

```bash
# 进入脚本目录
cd scripts

# 运行抓取脚本（需要 Node.js 16+）
node build-index.js

# 输出：../public/data/search-index.json
# 包含所有词条的标题、摘要、分类、类型
```

### 2. 本地预览

```bash
# 在 public/ 目录启动静态服务器
cd public
npx serve .
# 或
python3 -m http.server 8080
# 访问 http://localhost:8080
```

---

## 部署到灰机wiki首页

灰机wiki基于MediaWiki，首页可通过以下方式嵌入：

### 方式A：独立部署（推荐）

将 `public/` 目录部署到任意静态托管（GitHub Pages、Vercel、Cloudflare Pages等），
然后在wiki首页用 iframe 嵌入：

```mediawiki
<div style="width:100%;max-width:900px;margin:0 auto;">
  <iframe src="https://你的域名/search/" 
          style="width:100%;height:700px;border:none;" 
          loading="lazy">
  </iframe>
</div>
```

### 方式B：直接嵌入首页wikitext

在灰机wiki首页 wikitext 中，用 `<html>` 标签嵌入 `index.html` 的完整代码。
（需要wiki开启 `$wgRawHtml = true` 配置，请联系灰机wiki客服）

### 方式C：作为独立特殊页面

将搜索页做成 `MediaWiki:搜索助手.js` + `MediaWiki:搜索助手.css`，
通过小工具或模板调用。

---

## 更新索引

建议定期重新运行抓取脚本以同步新词条：

```bash
# cron 示例：每周一凌晨2点重新构建
0 2 * * 1 cd /path/to/santi-search/scripts && node build-index.js
```

也可以在 GitHub Actions 中设置定时任务自动重建并部署。

---

## 搜索功能说明

- **模糊搜索**：基于 Fuse.js，对标题（权重60%）、摘要（25%）、分类（15%）分级检索
- **类型过滤**：人物 / 科技 / 概念 / 组织 / 事件 / 地点 / 作品
- **相关度排序**：默认按 Fuse.js 评分降序；可切换为字母序
- **关键词高亮**：标题和摘要中的匹配字符高亮显示
- **分页加载**：每页12条，点击"加载更多"继续展示
- **键盘导航**：↑↓ 键导航卡片，Enter 跳转，Esc 清空
- **热门词条**：无输入时展示人气词条快捷入口
