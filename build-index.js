/**
 * 三体Wiki 搜索索引构建脚本
 * 
 * 用法：node build-index.js
 * 输出：../public/data/search-index.json
 * 
 * 原理：调用灰机wiki（MediaWiki）API，批量获取所有词条的
 * 标题、摘要、分类，构建成Fuse.js可用的搜索索引JSON。
 * 
 * 建议定期运行（如每周一次）以保持索引更新。
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const WIKI_BASE = 'https://santi.huijiwiki.com';
const API = `${WIKI_BASE}/api.php`;
const OUTPUT = path.join(__dirname, '../public/data/search-index.json');

// 类型判断关键词表
const TYPE_MAP = [
  { type: '人物',   color: '#60b4ff', keywords: ['叶文洁','罗辑','程心','汪淼','史强','章北海','云天明','维德','丁仪','申玉菲','沙瑞山','山杉惠子','比尔·盖茨','魏成'] },
  { type: '科技',   color: '#a8ff78', keywords: ['水滴','光粒','二向箔','曲率驱动','引力波','智子','探测器','纳米','飞船','核弹','粒子'] },
  { type: '概念',   color: '#ffd166', keywords: ['黑暗森林','宇宙社会学','猜疑链','技术爆炸','降维','归零者','执剑人','面壁','破壁','威慑'] },
  { type: '组织',   color: '#ff6b9d', keywords: ['三体组织','ETO','地球三体组织','UN','联合国','舰队','科学边界','审判日','自然选择'] },
  { type: '事件',   color: '#c77dff', keywords: ['古筝行动','面壁计划','阶梯计划','黑暗战役','执剑者','地球文明','末日之战','危机纪元'] },
  { type: '地点',   color: '#ff9a3c', keywords: ['三体世界','地球','太阳系','半人马','银河','三体星','水星','星舰','蓝星','新世界'] },
  { type: '作品',   color: '#64ffda', keywords: ['三体','黑暗森林','死神永生','小说','番外','电视剧','电影','漫画'] },
];

function guessType(title, categories = []) {
  const text = title + ' ' + categories.join(' ');
  for (const { type, keywords } of TYPE_MAP) {
    if (keywords.some(k => text.includes(k))) return type;
  }
  // 通过分类名推断
  if (categories.some(c => c.includes('人物'))) return '人物';
  if (categories.some(c => c.includes('科技') || c.includes('技术'))) return '科技';
  if (categories.some(c => c.includes('组织'))) return '组织';
  if (categories.some(c => c.includes('事件'))) return '事件';
  if (categories.some(c => c.includes('地点') || c.includes('地理'))) return '地点';
  if (categories.some(c => c.includes('概念'))) return '概念';
  return '词条';
}

function getTypeColor(type) {
  return TYPE_MAP.find(t => t.type === type)?.color || '#96b4d0';
}

// 封装 HTTPS GET（返回 Promise<string>）
function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'SantiWikiSearchBot/1.0' } }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

async function fetchAllPages() {
  const pages = [];
  let continueParam = '';
  let page = 0;

  console.log('📡 开始从灰机wiki API抓取词条...');

  while (true) {
    const params = new URLSearchParams({
      action: 'query',
      list: 'allpages',
      aplimit: '500',
      apnamespace: '0',
      apfilterredir: 'nonredirects',
      format: 'json',
      ...(continueParam ? { apcontinue: continueParam } : {})
    });

    const url = `${API}?${params}`;
    const raw = await get(url);
    const data = JSON.parse(raw);

    const batch = data.query?.allpages || [];
    pages.push(...batch.map(p => ({ id: p.pageid, title: p.title })));
    page++;
    process.stdout.write(`\r  已获取 ${pages.length} 个词条标题...`);

    if (data.continue?.apcontinue) {
      continueParam = data.continue.apcontinue;
      await new Promise(r => setTimeout(r, 200)); // 礼貌延迟
    } else {
      break;
    }
  }

  console.log(`\n✅ 共获取 ${pages.length} 个词条标题`);
  return pages;
}

async function fetchExtracts(pageIds) {
  // MediaWiki API每次最多50条
  const chunks = [];
  for (let i = 0; i < pageIds.length; i += 20) {
    chunks.push(pageIds.slice(i, i + 20));
  }

  const results = {};
  let done = 0;

  for (const chunk of chunks) {
    const params = new URLSearchParams({
      action: 'query',
      pageids: chunk.join('|'),
      prop: 'extracts|categories',
      exintro: '1',
      exsentences: '3',
      explaintext: '1',
      cllimit: '10',
      format: 'json',
    });

    const url = `${API}?${params}`;
    const raw = await get(url);
    const data = JSON.parse(raw);
    const queryPages = data.query?.pages || {};

    for (const [pid, info] of Object.entries(queryPages)) {
      const cats = (info.categories || []).map(c => c.title.replace('Category:', '').replace('分类:', ''));
      results[pid] = {
        extract: (info.extract || '').replace(/\s+/g, ' ').trim().slice(0, 200),
        categories: cats,
      };
    }

    done += chunk.length;
    process.stdout.write(`\r  已获取摘要: ${done}/${pageIds.length}`);
    await new Promise(r => setTimeout(r, 150));
  }

  console.log('');
  return results;
}

async function main() {
  try {
    // 1. 获取所有词条标题
    const pages = await fetchAllPages();

    // 2. 批量获取摘要和分类
    console.log('📄 获取词条摘要和分类...');
    const pageIds = pages.map(p => p.id);
    const extracts = await fetchExtracts(pageIds);

    // 3. 合并构建索引
    console.log('🔧 构建搜索索引...');
    const index = pages.map(p => {
      const ext = extracts[p.id] || {};
      const type = guessType(p.title, ext.categories || []);
      return {
        id: p.id,
        title: p.title,
        url: `${WIKI_BASE}/wiki/${encodeURIComponent(p.title)}`,
        summary: ext.extract || '',
        categories: ext.categories || [],
        type,
        typeColor: getTypeColor(type),
      };
    });

    // 4. 统计
    const typeStats = {};
    index.forEach(item => {
      typeStats[item.type] = (typeStats[item.type] || 0) + 1;
    });

    const output = {
      meta: {
        generated: new Date().toISOString(),
        total: index.length,
        source: WIKI_BASE,
        typeStats,
      },
      items: index,
    };

    // 5. 写入文件
    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
    fs.writeFileSync(OUTPUT, JSON.stringify(output, null, 2), 'utf-8');

    console.log(`\n✅ 索引构建完成！`);
    console.log(`   词条总数：${index.length}`);
    console.log(`   分类统计：`, typeStats);
    console.log(`   输出文件：${OUTPUT}`);
    console.log(`   文件大小：${(fs.statSync(OUTPUT).size / 1024).toFixed(1)} KB`);

  } catch (err) {
    console.error('❌ 构建失败：', err.message);
    process.exit(1);
  }
}

main();
