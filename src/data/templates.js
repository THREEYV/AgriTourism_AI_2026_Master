// 模板数据（抖音风格 · 实拍素材）
// layout：ecom = 助农带货（小黄车 + 价格标签）｜ vlog = 文旅打卡（定位 + 日期水印）｜ story = 纪实故事（电影黑边 + 章节字幕）
// 字幕中用【】包裹的词会以高亮花字显示
// 每个镜头：img = 实拍图（public/samples 下，来源与许可见 public/samples/CREDITS.md）
//           fx  = 运镜：push 推近 / pull 拉远 / pan-l、pan-r 横移 / tilt-u、tilt-d 上下摇
//           pos = 画面焦点（object-position），atmo = 氛围：sun 阳光 / mist 晨雾 / dust 浮尘 / steam 热气 / bokeh 灯光光斑 / embers 火星
//           grade = 单镜头调色（old = 旧胶片回忆）
import { products, matchProductName, resolveProduct, productFamily, findProduct } from './products'
import { footageAlts } from './footage'

// —— 模板数据占位（C-13）：文案里的具体数字/地名不再写死 ——
// 占位定义集中在这里维护；模板只用 placeholders: ['面积', ...] 声明用到哪些。
// 未填写时整句改用镜头上的定性 fallback，绝不回退到编造数字。
export const PLACEHOLDER_DEFS = {
  '面积': { label: '种植面积', unit: '亩', hint: '如 5000', max: 8, mode: 'numeric' },
  '节水比例': { label: '节水比例', unit: '%', hint: '如 40', max: 3, mode: 'numeric' },
  '认证项数': { label: '检测项数', unit: '项', hint: '如 28', max: 3, mode: 'numeric' },
  '户数': { label: '带动农户', unit: '户', hint: '如 300', max: 5, mode: 'numeric' },
  '增收倍数': { label: '增收倍数', unit: '倍', hint: '如 3', max: 2, mode: 'numeric' },
  '距离': { label: '每天行走', unit: '公里', hint: '如 10', max: 3, mode: 'numeric' },
  '海拔': { label: '茶园海拔', unit: '米', hint: '如 800', max: 5, mode: 'numeric' },
  '年数': { label: '年数', unit: '年', hint: '如 30', max: 3, mode: 'numeric' },
  '人均消费': { label: '人均消费', unit: '元', hint: '如 35', max: 4, mode: 'numeric' },
  '备料时间': { label: '备料时间', unit: '点', hint: '如 4', max: 2, mode: 'numeric' },
  '开播时间': { label: '开播时间', unit: '点', hint: '如 8', max: 2, mode: 'numeric' },
  '车程': { label: '高铁车程', unit: '小时', hint: '如 2', max: 2, mode: 'numeric' },
  '花灯数量': { label: '花灯数量', unit: '盏', hint: '如 十万', max: 6, mode: 'amount' },
  '摊位数量': { label: '美食摊位', unit: '个', hint: '如 200', max: 5, mode: 'numeric' },
  '观景台数量': { label: '观景台数量', unit: '个', hint: '如 5', max: 2, mode: 'numeric' },
  '行程': { label: '行程天数', unit: '', hint: '如 三天两晚', max: 8, mode: 'text' },
  '地点': { label: '地点', unit: '', hint: '如 山东 · 青岛', max: 16, mode: 'text' }
}
const PLACEHOLDER_RX = /\{([^{}]+)\}/g
const NUMERIC_RX = /^\d+(\.\d+)?$/
const AMOUNT_RX = /^[\d一二三四五六七八九十百千万亿]+$/

/** 占位输入的容错：去标签/控制符、折叠空白、限制长度；
 * numeric 只收数字（允许“40%”写法），amount 允许中文数量词，纯符号一律视为未填 */
export function sanitizeFillValue(value, max = 16, mode = 'text') {
  let s = String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>&"'`\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(1, max))
  if (mode === 'numeric') {
    s = s.replace(/%$/, '').trim()
    if (!NUMERIC_RX.test(s)) return ''
  } else if (mode === 'amount') {
    if (!AMOUNT_RX.test(s)) return ''
  } else if (!/[\p{L}\p{N}]/u.test(s)) return ''
  return Array.from(s).slice(0, Math.max(1, max)).join('')
}

/** 统一的占位填充：{key} → 用户值 + 单位；返回未填的 key 供调用方走定性兜底 */
export function fillPlaceholders(text, values = {}) {
  const missing = []
  const filled = String(text ?? '').replace(PLACEHOLDER_RX, (_, key) => {
    const spec = PLACEHOLDER_DEFS[key]
    const v = sanitizeFillValue(values?.[key], spec?.max || 16, spec?.mode || 'text')
    if (!v) { missing.push(key); return '' }
    return v + (spec?.unit || '')
  })
  return { text: filled, missing }
}

/** 单个模板实际用到的占位定义（去重、保持声明顺序） */
export function templatePlaceholders(tpl) {
  const keys = Array.isArray(tpl?.placeholders) ? tpl.placeholders : []
  return [...new Set(keys)].filter(k => PLACEHOLDER_DEFS[k]).map(k => ({ key: k, ...PLACEHOLDER_DEFS[k] }))
}

/** 模板标题的统一展示文案：画廊卡片与成片共用同一套占位填充。
 * 有任一占位未填时整句走 fallbackHeadline；没有兜底时去掉占位符，绝不显示裸 {xxx}。 */
export function fillHeadline(tpl, values = {}) {
  const t = tpl || {}
  const r = fillPlaceholders(String(t.headline || ''), values)
  if (!r.missing.length && r.text) return r.text
  const fb = String(t.fallbackHeadline || '')
  return (fb || String(t.headline || '').replace(/\{[^{}]+\}/g, '')).trim() || 'AI 创意视频'
}
const shots = (id, list) => list.map((s, i) => ({ img: `samples/${id}/${i + 1}.jpg`, ...s }))

export const templates = [
  // ———————— 助农 ————————
  {
    id: 'agri-apple', name: '农产品品牌宣传', desc: '产品卖点 · 产地故事', kind: '助农', layout: 'ecom',
    native: ['apple'],
    picker: { label: '农产品种类', originLabel: '产地', options: ['apple', 'banana', 'kiwi', 'peach', 'orange', 'tomato', 'fresh'] },
    palette: ['#cfe8c6', '#5f9a5c'], bgm: '轻快民谣', ratio: '9:16', duration: '15 秒', style: '清新自然', atmo: 'dust',
    headline: '咬一口\n满嘴爆汁！', account: '@老王家果园', tags: ['助农', '产地直发', '新鲜水果'],
    cart: { title: '脆甜红富士 · 5斤装', price: '29.9' },
    keywords: ['苹果', '果园', '红富士', '水果', '鲜果', '采摘'],
    prompt: '展示果园风光、采摘过程和产品包装，突出自然、新鲜与产地特色。',
    scenes: shots('agri-apple', [
      { visual: '清晨果园全景，阳光洒在挂满{品名}的果树上，镜头缓慢横移', caption: '天刚亮 【果园】就醒了', fx: 'pan-r', atmo: 'sun' },
      { visual: '枝头上成串的{品名}近景特写，果实饱满色泽鲜亮', caption: '挂满枝头 个个【又大又红】', fx: 'push' },
      { visual: '果农在果园里现摘{品名}并装进纸箱，动作麻利', caption: '现摘现发 【当天】就打包', fx: 'pull', pos: '50% 40%' },
      { visual: '果农捧着{品名}面向镜头微笑推荐，身后是果园', caption: '家人们 【点下方小黄车】', fx: 'pan-l', atmo: 'none' }
    ])
  },
  {
    id: 'agri-harvest', name: '乡村丰收记录', desc: '田园风光 · 丰收氛围', kind: '助农', layout: 'story',
    native: ['rice'],
    picker: { label: '作物品种', originLabel: '种植地', options: ['rice-wuchang', 'rice-panjin', 'rice-wannian', 'rice-xiangshui', 'rice'] },
    palette: ['#f3dd9c', '#b98a35'], bgm: '温暖弦乐', ratio: '16:9', duration: '30 秒', style: '纪实风格', atmo: 'sun',
    headline: '又是一年\n丰收季', account: '@稻香村的阿强', tags: ['丰收', '乡村生活', '三农'], loc: '中国 · 稻乡',
    keywords: ['稻', '丰收', '米', '收割', '粮', '秋收', '麦'],
    prompt: '展现秋日丰收景象，金黄的稻田、忙碌的农民和堆满果实的粮仓。',
    placeholders: ['年数'],
    scenes: shots('agri-harvest', [
      { visual: '金黄的稻田随风起伏，一望无际，航拍缓慢推进', caption: '金色稻浪 【一眼望不到边】', fx: 'pan-r' },
      { visual: '老农站在稻田里捧起沉甸甸的稻穗，开心地笑', caption: '种了【{年数}】地的老爸笑了', fx: 'push', pos: '45% 40%', fallback: '种了【一辈子】地的老爸笑了' },
      { visual: '收割机在稻田里收割，稻草和尘土飞扬', caption: '收割机一开 【一天百亩】', fx: 'pan-l', atmo: 'dust' },
      { visual: '一碗刚煮好的白米饭冒着热气，近景特写', caption: '这一碗米饭 【格外香】', fx: 'push', atmo: 'steam' }
    ])
  },
  {
    id: 'agri-enterprise', name: '农业企业形象', desc: '生产实力 · 品牌介绍', kind: '助农', layout: 'story',
    native: ['tomato'], keepScenes: true,
    picker: { label: '主营产品', originLabel: '基地所在地', options: ['tomato', 'rice', 'tea', 'orange', 'apple', 'fresh'] },
    palette: ['#cfe1ea', '#5d8aa3'], bgm: '大气商务', ratio: '16:9', duration: '30 秒', style: '电影质感', atmo: 'none',
    headline: '一颗好菜的\n科技之旅', account: '@绿源农业科技', tags: ['智慧农业', '乡村振兴'], loc: '中国 · 蔬菜基地',
    keywords: ['企业', '基地', '大棚', '智能', '灌溉', '检测', '科技', '合作社'],
    prompt: '现代化农业生产基地，智能灌溉系统，标准化的生产线。',
    placeholders: ['面积', '节水比例', '认证项数', '户数'],
    scenes: shots('agri-enterprise', [
      { visual: '现代化种植基地全景，整齐的连栋大棚，航拍', caption: '【{面积}】现代化种植基地', fx: 'pan-r', atmo: 'sun', fallback: '【现代化】种植基地' },
      { visual: '大棚里滴灌管正在给作物滴水，近景特写', caption: '智能滴灌 【省水{节水比例}】', fx: 'push', fallback: '智能滴灌 【更省水】' },
      { visual: '质检员在实验室里检测农产品样品', caption: '出厂前 【{认证项数}】品质检测', fx: 'tilt-u', fallback: '出厂前 【多重】品质检测' },
      { visual: '基地负责人和周边农户一起站在田间合影，开心交流', caption: '带动【{户数}】农户增收', fx: 'pull', pos: '50% 35%', fallback: '带动【周边农户】增收' }
    ])
  },
  {
    id: 'agri-kiwi', name: '特色农产品介绍', desc: '地方特产 · 品质保证', kind: '助农', layout: 'ecom',
    native: ['kiwi'],
    picker: { label: '特产品类', originLabel: '原产地', options: ['kiwi', 'orange', 'apple', 'peach', 'banana', 'tea-longjing', 'rice-wuchang'] },
    palette: ['#dcedbe', '#7fae43'], bgm: '轻松流行', ratio: '9:16', duration: '15 秒', style: '活力宣传', atmo: 'none',
    headline: '切开是红心的\n猕猴桃！', account: '@秦岭果妹', tags: ['红心猕猴桃', '助农', '源头好货'],
    cart: { title: '红心猕猴桃 · 24枚装', price: '39.9' },
    keywords: ['猕猴桃', '特产', '秦岭', '地理标志', '红心'],
    prompt: '当地特色农产品，从田间到餐桌的全过程展示。',
    scenes: shots('agri-kiwi', [
      { visual: '秦岭山脚下的{品名}果园，薄雾缭绕，镜头横移', caption: '【秦岭北麓】国家地理标志', fx: 'pan-r', atmo: 'mist' },
      { visual: '一把刀切开{品名}，露出新鲜果肉，近景特写', caption: '一刀切开 竟然是【红心】', fx: 'push' },
      { visual: '{品名}果肉特写，汁水饱满', caption: '酸甜比 【刚刚好】', fx: 'pull' },
      { visual: '{品名}整齐装箱，果农面向镜头点头', caption: '坏果包赔 【放心下单】', fx: 'pan-l' }
    ])
  },
  {
    id: 'agri-tech', name: '农业技术科普', desc: '种植技巧 · 技术介绍', kind: '助农', layout: 'story',
    native: ['tomato'], subject: '番茄', noCart: true,
    picker: { label: '科普作物', originLabel: '种植基地', options: ['tomato', 'apple', 'kiwi', 'orange', 'rice', 'tea'] },
    palette: ['#dfe4f6', '#7c8fd0'], bgm: '舒缓钢琴', ratio: '16:9', duration: '30 秒', style: '纪实风格', atmo: 'none',
    headline: '番茄增产\n3个小妙招', account: '@农技站李老师', tags: ['农技知识', '种植技巧', '涨知识'], loc: '中国 · 蔬菜基地',
    keywords: ['种植', '技术', '科普', '番茄', '病虫', '施肥', '育苗', '技巧'],
    prompt: '科学种植方法，病虫害防治，提高产量的实用技巧。',
    scenes: shots('agri-tech', [
      { visual: '育苗盘里一排排{品名}壮苗，农技员用手轻轻移栽幼苗，近景特写', caption: '第一招 【育好壮苗】', fx: 'push', pos: '40% 50%' },
      { visual: '农技员在{品名}种植地里翻开叶片背面，仔细检查虫害', caption: '第二招 【定期查虫】早发现', fx: 'tilt-d' },
      { visual: '滴灌管把水肥滴到{品名}根部，植株长势旺盛、挂满果实', caption: '第三招 【水肥一体】增产两成', fx: 'pan-r' },
      { visual: '农技员站在{品名}种植地里面向镜头讲解，手里拿着刚摘下的{品名}', caption: '先【收藏】 慢慢学', fx: 'pull' }
    ])
  },
  {
    id: 'agri-village', name: '乡村振兴宣传', desc: '乡村建设 · 产业发展', kind: '助农', layout: 'story',
    native: ['tea'], subject: '白茶', keepScenes: true,
    picker: { label: '村里特色产业', originLabel: '所在村镇', options: ['tea-anjibai', 'rice', 'orange', 'kiwi', 'fresh'] },
    palette: ['#f0dccb', '#b77d55'], bgm: '激昂进行', ratio: '16:9', duration: '30 秒', style: '电影质感', atmo: 'none',
    headline: '十年前的穷山村\n现在变成这样', account: '@幸福村村委会', tags: ['乡村振兴', '美丽乡村'], loc: '{地点}',
    keywords: ['乡村振兴', '村', '白茶', '建设', '增收', '美丽乡村', '竹'],
    prompt: '美丽乡村建设成果，特色产业带动村民增收的故事。',
    placeholders: ['增收倍数', '地点'],
    scenes: shots('agri-village', [
      { visual: '老旧的村子土路和老房子，画面略带怀旧色调', caption: '这是【十年前】的村子', fx: 'push', grade: 'old' },
      { visual: '如今山坡上成片的{品名}种植园，村民在劳作', caption: '如今 【白茶产业】兴起', fx: 'pan-r', atmo: 'mist' },
      { visual: '村民在新修的村道和新房前开心交流', caption: '人均收入 【翻了{增收倍数}】', fx: 'pan-l', fallback: '人均收入 【翻了番】' },
      { visual: '美丽乡村全景，新房整齐，阳光明媚，镜头上摇', caption: '欢迎来 【我们村】看看', fx: 'tilt-u', atmo: 'sun' }
    ])
  },
  {
    id: 'agri-live', name: '直播带货预告', desc: '开播预热 · 爆品种草', kind: '助农', layout: 'ecom',
    native: ['peach'], subject: '水蜜桃', beatsAlways: true,
    picker: { label: '直播主推商品', originLabel: '发货地', options: ['peach', 'apple', 'kiwi', 'orange', 'banana', 'fresh'] },
    palette: ['#f8d3dc', '#d46a85'], bgm: '动感节拍', ratio: '9:16', duration: '15 秒', style: '活力宣传', atmo: 'sun',
    headline: '今晚{开播时间}\n田间直播！', fallbackHeadline: '今晚开播\n田间直播！',
    account: '@果园主播小桃', tags: ['直播预告', '水蜜桃', '助农直播'],
    cart: { title: '水蜜桃 · 直播间专享', price: '19.9' },
    keywords: ['直播', '带货', '桃', '预告', '优惠', '下单'],
    prompt: '主播在田间预告直播时间，展示爆款农产品与限时优惠，营造抢购氛围。',
    placeholders: ['开播时间'],
    scenes: shots('agri-live', [
      { visual: '主播在{品名}果园里面向镜头热情挥手，预告直播', caption: '今晚{开播时间} 【桃园现场开播】', generic: '今晚{开播时间} 【果园现场开播】', fx: 'push', fallback: '今晚【桃园现场开播】', genericFallback: '今晚【果园现场开播】' },
      { visual: '主播手捧{品名}展示，近景特写饱满多汁', caption: '一掐【一兜水】的水蜜桃', generic: '今晚主推 【{品名}】', fx: 'pan-r', atmo: 'none' },
      { visual: '一箱箱{品名}整齐摆放，镜头横移', caption: '直播间 【买二送一】', fx: 'pan-l', atmo: 'none' },
      { visual: '主播在果园里对着手机支架准备开播，面带笑容', caption: '点【预约】 开播提醒你', fx: 'pull' }
    ])
  },
  {
    id: 'agri-ranch', name: '生态养殖展示', desc: '绿色养殖 · 放心品质', kind: '助农', layout: 'vlog',
    native: ['milk', 'beef'], subject: '牛奶',
    picker: { label: '养殖产品', originLabel: '牧场地址', options: ['milk', 'beef'] },
    palette: ['#d6ebd2', '#6f9f6c'], bgm: '田园清晨', ratio: '16:9', duration: '30 秒', style: '纪实风格', atmo: 'none',
    headline: '这些牛\n每天爬山吃草', account: '@草原牧场阿木', tags: ['生态养殖', '草原', '放心奶'], loc: '中国 · 草原牧场',
    keywords: ['养殖', '牛', '羊', '草原', '牧场', '奶', '生态'],
    prompt: '山坡草场上的生态放养，干净的养殖环境与全程可追溯的品质管理。',
    placeholders: ['距离'],
    scenes: shots('agri-ranch', [
      { visual: '牛群在山坡草场上自由吃草，镜头缓慢横移', caption: '每天要走【{距离}】吃草', fx: 'pan-r', atmo: 'sun', fallback: '每天要走【很远】吃草' },
      { visual: '牛群在清澈的山泉溪边饮水', caption: '喝的是【山泉水】', fx: 'pull', pos: '50% 70%' },
      { visual: '牛耳朵上的耳标特写，牧民在旁边查看', caption: '每一头都有【身份证】', fx: 'push' },
      { visual: '牧场清晨，牧民提着奶桶走过草场', caption: '这样的牛奶 【你想尝尝吗】', fx: 'tilt-d', pos: '50% 60%' }
    ])
  },
  {
    id: 'agri-tea', name: '茶园品牌故事', desc: '茶山风光 · 匠心制茶', kind: '助农', layout: 'story',
    native: ['tea'],
    picker: { label: '茶叶品种', originLabel: '茶园地址', options: ['tea-longjing', 'tea-dahongpao', 'tea-tieguanyin', 'tea-maojian', 'tea-maofeng', 'tea-puer', 'tea-anjibai'] },
    palette: ['#dbe9c6', '#7d9a4f'], bgm: '古琴清音', ratio: '16:9', duration: '30 秒', style: '国风人文', atmo: 'none',
    headline: '一杯好茶\n要等一整年', account: '@茶山陈师傅', tags: ['茶园', '非遗制茶', '慢生活'], loc: '中国 · 茶山',
    keywords: ['茶', '茶园', '茶山', '炒茶', '采茶', '岩茶'],
    prompt: '云雾茶山、采茶女手采嫩芽、传统炒茶工艺，讲述一杯好茶的由来。',
    placeholders: ['海拔'],
    scenes: shots('agri-tea', [
      { visual: '云雾缭绕的高山茶园，茶垄层层叠叠，航拍缓慢横移', caption: '海拔【{海拔}】的云雾茶山', fx: 'pan-r', atmo: 'mist', fallback: '【高山云雾】里的茶山' },
      { visual: '采茶人的手在茶树上采摘一芽一叶的嫩芽，近景特写', caption: '一芽一叶 【全靠手采】', fx: 'push', atmo: 'sun' },
      { visual: '制茶师傅在铁锅里手工揉捻炒制茶叶', caption: '手工揉捻 【条索紧实】', fx: 'pull' },
      { visual: '热水冲入茶杯，茶叶舒展，热气升腾，近景特写', caption: '泡一杯 【品山野】', fx: 'push', atmo: 'steam' }
    ])
  },
  // ———————— 文旅 ————————
  {
    id: 'tour-laoshan', name: '景区形象宣传', desc: '自然风光 · 人文故事', kind: '文旅', layout: 'vlog',
    picker: { label: '景区名称', addrLabel: '景区地址', options: [['崂山风景区', '山东 · 青岛'], ['黄山风景区', '安徽 · 黄山'], ['张家界国家森林公园', '湖南 · 张家界'], ['峨眉山', '四川 · 乐山'], ['泰山', '山东 · 泰安']] },
    palette: ['#cbe4e4', '#4f8e8a'], bgm: '空灵国风', ratio: '16:9', duration: '30 秒', style: '电影质感', atmo: 'none',
    headline: '这里不是仙境\n是我的家乡', account: '@文旅小鹿', tags: ['旅行推荐', '人间仙境', '家乡的风景'], loc: '中国 · 山野',
    keywords: ['景区', '山', '云海', '仙境', '崂山', '风景', '古建', '日落'],
    prompt: '展示古城风貌、非遗文化和特色民宿，体现深厚的历史底蕴与现代旅游体验。',
    scenes: shots('tour-laoshan', [
      { visual: '山顶云海翻涌，日出光线穿过云层，航拍', caption: '云海翻涌 【像在仙境】', fx: 'pan-r', atmo: 'mist' },
      { visual: '古朴的道观古建筑群，镜头缓慢推进', caption: '百年古建 【一步一景】', fx: 'push', atmo: 'dust' },
      { visual: '游客沿着山间石阶慢慢往上走', caption: '沿着石阶 【慢慢走】', fx: 'tilt-u' },
      { visual: '日落时分山海全景，金色余晖', caption: '日落时分 【美哭了】', fx: 'pull', atmo: 'sun' }
    ])
  },
  {
    id: 'tour-rural', name: '乡村旅游推广', desc: '乡野体验 · 特色民宿', kind: '文旅', layout: 'vlog',
    picker: { label: '乡村 / 民宿', addrLabel: '所在村镇', options: [['莫干山民宿', '浙江 · 德清'], ['婺源篁岭', '江西 · 婺源'], ['袁家村', '陕西 · 礼泉'], ['阳朔遇龙河', '广西 · 阳朔'], ['安吉余村', '浙江 · 安吉']] },
    palette: ['#d9ebcb', '#74a861'], bgm: '惬意吉他', ratio: '9:16', duration: '15 秒', style: '清新自然', atmo: 'none',
    headline: '周末逃离城市\n来乡下住两天', account: '@周末去哪儿', tags: ['周末去哪儿', '宝藏民宿', '遛娃'], loc: '中国 · 乡野',
    keywords: ['民宿', '乡村游', '草莓', '露营', '篝火', '周末', '田园', '农家乐', '慢生活'],
    prompt: '田园风光、农家乐体验和乡村慢生活，展现美丽乡村新面貌。',
    placeholders: ['人均消费'],
    scenes: shots('tour-rural', [
      { visual: '推开民宿木窗，窗外是满眼绿色的田园', caption: '推开窗 【满眼都是绿】', fx: 'pan-r', atmo: 'sun' },
      { visual: '大人带着孩子在草莓地里采摘', caption: '带娃 【摘草莓】', fx: 'push' },
      { visual: '夜晚一群人围着篝火聊天，火光映在脸上', caption: '晚上 【围着篝火】聊天', fx: 'pull', atmo: 'embers' },
      { visual: '乡村田园全景，阳光明媚，镜头横移', caption: '人均【{人均消费}】就能玩', fx: 'pan-l', atmo: 'sun', fallback: '人均【不贵】就能玩' }
    ])
  },
  {
    id: 'tour-food', name: '地方美食介绍', desc: '特色美食 · 地域文化', kind: '文旅', layout: 'vlog',
    picker: { label: '美食名称', addrLabel: '店铺地址', options: [['重庆老火锅', '重庆 · 渝中'], ['兰州牛肉面', '甘肃 · 兰州'], ['柳州螺蛳粉', '广西 · 柳州'], ['西安肉夹馍', '陕西 · 西安'], ['长沙臭豆腐', '湖南 · 长沙']] },
    palette: ['#f5d9bb', '#cf7f3f'], bgm: '市井烟火', ratio: '9:16', duration: '15 秒', style: '活力宣传', atmo: 'steam',
    headline: '本地人才知道的\n宝藏小馆', account: '@吃货阿飞', tags: ['探店', '本地美食', '性价比'], loc: '{地点}',
    keywords: ['美食', '小吃', '火锅', '厨', '探店', '面', '菜', '味道'],
    prompt: '当地特色美食制作过程，从食材选择到烹饪技艺的全方位展示。',
    placeholders: ['备料时间', '年数', '人均消费', '地点'],
    scenes: shots('tour-food', [
      { visual: '凌晨小馆后厨，老板在备料，灯光温暖', caption: '老板凌晨【{备料时间}】就备料', fx: 'pan-r', atmo: 'none', fallback: '老板凌晨【就开始备料】' },
      { visual: '老师傅熟练地制作地方美食，手法特写', caption: '祖传【{年数}】的手艺', fx: 'push', atmo: 'embers', fallback: '祖传【几代人】的手艺' },
      { visual: '食客夹起一口美食送进嘴里，表情满足', caption: '一口下去 【太香了】', fx: 'pull' },
      { visual: '热闹的小馆里坐满食客，桌上摆满菜', caption: '人均【{人均消费}】 吃到扶墙', fx: 'pan-l', fallback: '人均【几十块】 吃到扶墙' }
    ])
  },
  {
    id: 'tour-heritage', name: '非遗文化宣传', desc: '传统技艺 · 活态传承', kind: '文旅', layout: 'story',
    picker: { label: '非遗项目', addrLabel: '传承地', subjectIn: { scene: 3, from: '非遗' }, options: [['苏绣', '江苏 · 苏州'], ['蜀绣', '四川 · 成都'], ['湘绣', '湖南 · 长沙'], ['川剧变脸', '四川 · 成都'], ['景德镇手工制瓷', '江西 · 景德镇']] },
    palette: ['#efd3cf', '#a8574d'], bgm: '传统民乐', ratio: '16:9', duration: '30 秒', style: '国风人文', atmo: 'dust',
    headline: '这门手艺\n快没人会了', account: '@非遗守艺人', tags: ['非遗', '传统手艺', '匠心'], loc: '{地点}',
    keywords: ['非遗', '刺绣', '手艺', '传承', '川剧', '文化', '匠'],
    prompt: '非物质文化遗产的传承故事，匠人精神和传统工艺之美。',
    placeholders: ['年数', '地点'],
    scenes: shots('tour-heritage', [
      { visual: '绣娘手持针线在绣绷上刺绣，近景特写', caption: '一根针 【绣了{年数}】', fx: 'push', pos: '50% 45%', fallback: '一根针 【绣了一辈子】' },
      { visual: '一幅精美的刺绣作品慢慢展开', caption: '一幅作品 【要绣一整年】', fx: 'pan-r' },
      { visual: '传统戏曲演员在舞台上表演，灯光绚丽', caption: '非遗舞台 【惊艳全场】', fx: 'pull', pos: '45% 40%', atmo: 'none' },
      { visual: '老艺人手把手教年轻人做手艺', caption: '让更多人 【看见非遗】', fx: 'tilt-d' }
    ])
  },
  {
    id: 'tour-city', name: '城市形象宣传', desc: '城市名片 · 整体形象', kind: '文旅', layout: 'vlog',
    picker: { label: '城市', addrLabel: '打卡地标', subjectIn: { scene: 3, from: '这座城' }, options: [['青岛', '栈桥 · 八大关'], ['厦门', '鼓浪屿 · 环岛路'], ['大连', '星海广场 · 滨海路'], ['烟台', '烟台山 · 养马岛'], ['威海', '幸福门 · 火炬八街']] },
    palette: ['#d5def0', '#5f78ad'], bgm: '都市电子', ratio: '16:9', duration: '30 秒', style: '电影质感', atmo: 'none',
    headline: '来了就不想走\n的城市', account: '@城市漫游者', tags: ['城市旅行', 'citywalk'], loc: '{地点}',
    keywords: ['城市', '天际线', '地标', '高铁', '老街', '青岛', '海边'],
    prompt: '城市地标建筑、现代化发展和独特的人文景观。',
    placeholders: ['车程', '地点'],
    scenes: shots('tour-city', [
      { visual: '海边城市天际线，晨雾中的高楼，航拍', caption: '海边的【天际线】', fx: 'pan-r', atmo: 'mist' },
      { visual: '高铁驶入车站', caption: '高铁【{车程}】直达', fx: 'push', fallback: '高铁【直达】' },
      { visual: '红瓦屋顶和绿树掩映的老城区，碧海蓝天', caption: '红瓦绿树 【碧海蓝天】', fx: 'pan-l' },
      { visual: '城市夜景灯火璀璨，镜头缓慢拉远', caption: '这座城 【等你来】', fx: 'pull', atmo: 'bokeh' }
    ])
  },
  {
    id: 'tour-festival', name: '节庆活动宣传', desc: '民俗节庆 · 特色活动', kind: '文旅', layout: 'vlog',
    picker: { label: '节庆名称', addrLabel: '举办地点', subjectIn: { scene: 3, from: '元宵当晚' }, options: [['自贡灯会', '四川 · 自贡'], ['秦淮灯会', '江苏 · 南京'], ['豫园灯会', '上海 · 黄浦'], ['西安城墙灯会', '陕西 · 西安']] },
    palette: ['#f6d4c6', '#cf5f45'], bgm: '喜庆锣鼓', ratio: '9:16', duration: '15 秒', style: '活力宣传', atmo: 'bokeh',
    headline: '一年一次！\n灯会开幕了', account: '@古城文旅', tags: ['灯会', '元宵节', '年味'], loc: '中国 · 古城',
    keywords: ['节', '灯会', '舞龙', '舞狮', '庆典', '民俗', '烟花', '元宵'],
    prompt: '传统节日庆典、民俗表演和特色活动的热闹场面。',
    placeholders: ['花灯数量', '摊位数量'],
    scenes: shots('tour-festival', [
      { visual: '成片的花灯同时点亮，夜色中流光溢彩', caption: '【{花灯数量}】花灯点亮', fx: 'push', fallback: '【成片】花灯点亮' },
      { visual: '舞龙舞狮表演，锣鼓喧天，人群围观', caption: '舞龙舞狮 【锣鼓喧天】', fx: 'pan-r', atmo: 'none' },
      { visual: '热闹的夜市美食摊位冒着热气', caption: '【{摊位数量}】美食摊位', fx: 'pan-l', atmo: 'steam', fallback: '【超多】美食摊位' },
      { visual: '夜空中烟花绽放，人群欢呼', caption: '元宵当晚 【不见不散】', fx: 'pull', atmo: 'embers' }
    ])
  },
  {
    id: 'tour-study', name: '研学旅行推广', desc: '自然课堂 · 寓教于乐', kind: '文旅', layout: 'vlog',
    picker: { label: '研学基地', addrLabel: '基地地址', options: [['稻田农耕研学营', '浙江 · 安吉'], ['非遗书法研学营', '安徽 · 宣城'], ['森林自然课堂', '云南 · 西双版纳'], ['茶山研学基地', '福建 · 武夷山']] },
    palette: ['#d3e6f1', '#5b98b8'], bgm: '童趣轻快', ratio: '16:9', duration: '30 秒', style: '清新自然', atmo: 'none',
    headline: '让孩子在田野里\n上一堂课', account: '@自然研学营', tags: ['研学', '亲子游', '自然教育'], loc: '中国 · 乡村',
    keywords: ['研学', '孩子', '课堂', '亲子', '学习', '书法', '插秧'],
    prompt: '孩子们走进田野和非遗工坊，动手体验农事与传统技艺，在旅行中学习成长。',
    placeholders: ['行程'],
    scenes: shots('tour-study', [
      { visual: '孩子们背着书包走进乡村，阳光明媚', caption: '研学出发 【走进乡村】', fx: 'pan-r', atmo: 'sun' },
      { visual: '孩子们在水田里跟着老师学插秧', caption: '田间课堂 【学插秧】', fx: 'push', pos: '50% 40%' },
      { visual: '孩子们在课堂里认真练习毛笔字', caption: '书法课堂 【动手体验】', fx: 'pull' },
      { visual: '孩子们在田间开心地合影', caption: '{行程} 【收获满满】', fx: 'pan-l', atmo: 'sun', fallback: '住上两晚 【收获满满】' },
      { visual: '孩子们跟着老师走进森林观察植物', caption: '走进森林 【自然课堂】', fx: 'pan-r', atmo: 'sun' }
    ])
  },
  {
    id: 'tour-night', name: '古镇夜游宣传', desc: '灯火夜景 · 沉浸体验', kind: '文旅', layout: 'vlog',
    picker: { label: '古镇名称', addrLabel: '古镇地址', subjectIn: { scene: 0, from: '古镇' }, options: [['凤凰古城', '湖南 · 湘西'], ['乌镇', '浙江 · 桐乡'], ['西塘', '浙江 · 嘉善'], ['周庄', '江苏 · 昆山'], ['阆中古城', '四川 · 南充']] },
    palette: ['#2a2540', '#5a4f9e'], bgm: '氛围电子', ratio: '9:16', duration: '15 秒', style: '电影质感', atmo: 'bokeh',
    headline: '晚上的古镇\n美到失语', account: '@夜游达人', tags: ['夜游', '古镇', '出片圣地'], loc: '{地点}',
    keywords: ['夜', '古镇', '灯笼', '夜游', '夜市', '船'],
    prompt: '华灯初上的古镇，石板路、灯笼长廊、水上光影秀和热闹的夜市。',
    placeholders: ['地点'],
    scenes: shots('tour-night', [
      { visual: '华灯初上的古镇全景，灯火倒映在河面', caption: '华灯初上 【古镇入夜】', fx: 'pull' },
      { visual: '挂满红灯笼的长廊，游客拍照', caption: '灯笼长廊 【随手出片】', fx: 'pan-r' },
      { visual: '游船在古镇河道上夜游，水面波光粼粼', caption: '乘船夜游 【水上光影】', fx: 'push' },
      { visual: '古镇夜市热闹，小吃摊冒着热气', caption: '夜市烟火 【越夜越美】', fx: 'pan-l', atmo: 'steam' }
    ])
  },
  {
    id: 'tour-drive', name: '自驾路线推荐', desc: '风景公路 · 一路畅游', kind: '文旅', layout: 'vlog',
    picker: { label: '路线名称', addrLabel: '起点 → 终点', subjectIn: { scene: 3, from: '这条路线' }, options: [['青岛滨海公路', '石老人 → 崂山'], ['海南环岛旅游公路', '海口 → 三亚'], ['厦门环岛路', '椰风寨 → 观音山'], ['大连滨海路', '棒棰岛 → 老虎滩'], ['威海环海路', '国际海水浴场 → 那香海']] },
    palette: ['#dde8cb', '#7d9b55'], bgm: '公路民谣', ratio: '16:9', duration: '30 秒', style: '活力宣传', atmo: 'none',
    headline: '这条公路\n一定要自驾一次', account: '@自驾去远方', tags: ['自驾游', '旅行攻略', '风景公路'], loc: '中国 · 海岸公路',
    keywords: ['自驾', '公路', '路线', '海岸', '开车', '旅行'],
    prompt: '沿着蜿蜒的风景公路自驾，串联山海、村落和观景台，推荐一条精品旅游路线。',
    placeholders: ['观景台数量'],
    scenes: shots('tour-drive', [
      { visual: '汽车行驶在一边是山一边是海的公路上，航拍跟随', caption: '一边是山 【一边是海】', fx: 'pan-r', atmo: 'sun' },
      { visual: '公路在山间蜿蜒盘旋，航拍俯视', caption: '每个弯道 【都是壁纸】', fx: 'tilt-d' },
      { visual: '汽车停在观景台旁，游客眺望远方风景', caption: '【{观景台数量}】必停观景台', fx: 'pan-l', atmo: 'sun', fallback: '【多个】必停观景台' },
      { visual: '汽车在阳光下沿着公路远去', caption: '收藏这条路线 【说走就走】', fx: 'push', atmo: 'sun' },
      { visual: '车窗外风景飞速掠过，镜头从车内拍出', caption: '一路向前 【风景在路上】', fx: 'pan-r', atmo: 'sun' }
    ])
  }
]

export const agriTemplates = templates.filter(t => t.kind === '助农')
export const tourismTemplates = templates.filter(t => t.kind === '文旅')
export const findTemplate = name => templates.find(t => t.name === name)

/** 素材地址：small = 缩略图（列表、封面、头像用） */
const BASE = import.meta.env.BASE_URL || '/'
export function photo(img, small) {
  if (!img) return ''
  if (/^(data:|blob:|https?:)/.test(img)) return img
  return BASE + (small ? img.replace(/\.jpg$/, '_s.jpg') : img)
}
/** 模板封面 = 第一个镜头 */
export const tplCover = t => photo(t?.scenes?.[0]?.img, true)

/** 根据描述文字匹配最接近的模板（文生视频用来挑选画面）
 * 关键词越长权重越高，减少“都命中 1 个短词”时的随机平局；只有得分更高才替换 */
export function matchTemplate(text = '', kind) {
  const pool = kind ? templates.filter(t => t.kind === kind) : templates
  let best = null, score = 0
  for (const t of pool) {
    const s = t.keywords.reduce((n, k) => n + (String(text).includes(k) ? Math.max(2, k.length) : 0), 0)
    if (s > score) { best = t; score = s }
  }
  return best
}

/** 去掉高亮标记 */
export const plain = s => String(s || '').replace(/[【】]/g, '')
/** 拆分字幕：【】内为高亮 */
export const captionParts = s => String(s || '').split(/(【[^】]*】)/).filter(Boolean)
  .map(p => p.startsWith('【') ? { t: p.slice(1, -1), hl: true } : { t: p, hl: false })

/** 根据名称生成稳定的“点赞/评论/收藏/转发/播放”数据 */
export function statsOf(seed = '') {
  let h = 7
  for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) % 100003
  const w = n => n >= 10000 ? (n / 10000).toFixed(1) + 'w' : String(n)
  const likes = 8000 + (h % 90000)
  return { likes: w(likes), comments: w(Math.round(likes / 9)), stars: w(Math.round(likes / 5)), shares: w(Math.round(likes / 7)), plays: w(likes * 11) }
}

/** 统一的镜头时长表：预览、播放器、导出共用，长文案多停留一点。
 * 总时长严格等于所选时长，不再出现「预览被钳到 4.2s、导出却按总时长均分」的两套算法。 */
export function sceneMsList(duration = '15 秒', scenes = []) {
  const totalMs = Math.max(3000, (parseInt(duration, 10) || 15) * 1000)
  const weights = scenes.map(s => 10 + plain(s?.caption || '').length)
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  // 短时长下不能按 1.6s/镜兜底，否则 5 秒 4 镜会超总时长；下限随镜头数收缩
  const minMs = Math.min(1600, Math.floor(totalMs / (scenes.length || 1) * 0.6))
  const list = weights.map(w => Math.max(minMs, Math.round(totalMs * w / sum)))
  // 四舍五入/下限带来的误差补到最后一镜，保证总和严格等于所选时长
  if (list.length) list[list.length - 1] += totalMs - list.reduce((a, b) => a + b, 0)
  return list
}

// —— 文案一致性工具：一套规则同时服务「选镜头」「填字幕」「校验模型文案」 ——
// 文案槽位：与模型返回的 6 条字幕顺序一致
const SLOT_ORDER = ['hook', 'origin', 'point', 'process', 'care', 'cta']
// 只保留「画面描述」类分句，过滤掉「帮我生成…/时长15秒/风格清新」这类操作指令
const INSTRUCTION = /(帮我|请|生成|制作|做一个|来一个|视频|时长|秒|比例|横屏|竖屏|风格|配乐|bgm|动起来|镜头运动|要求)/i
// 素材取景位：同一张图在不同任务里换构图，弱化「同一批图完全一样」的观感
const FOCUS = ['50% 45%', '46% 52%', '54% 48%', '50% 58%']

const bigrams = text => {
  const s = String(text || '').replace(/[，,。；;、！!？?…\s·【】]/g, '')
  const out = []
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2))
  return out
}

/** 用户描述里真正描述画面的分句（指令句会被丢弃，避免「帮我生成…」变成字幕） */
function userClauses(text = '') {
  return promptClauses(text)
    .map(s => s.replace(/^(请|帮我|麻烦)\s*/, '').trim())
    .filter(s => s.length >= 2 && !INSTRUCTION.test(s))
}

/** 用描述生成一个可读的标题（替代「描述首句直接截 10 字」） */
export function titleFromPrompt(prompt = '', fallback = 'AI 创意视频') {
  const c = userClauses(prompt)[0]
  return plain(clipCaption(c || fallback, 14)).trim() || fallback
}

/** 文案是否提到了「与当前画面品类不符」的其它农产品（模型幻觉的主要表现）。
 * 品类别名（如“红富士”“芭蕉”）也算命中，但「特产/种植」这类通用词不当作冲突。 */
const GENERIC_WORDS = new Set(['特产', '种植', '养殖', '技术', '科普', '美食', '文化', '传承', '手艺', '乡村', '农业', '水果', '蔬菜', '企业', '基地', '直播', '带货', '下单', '优惠', '采摘', '丰收'])
function conflictsProduct(text, product) {
  const s = String(text || '')
  if (!s) return false
  if (product && s.includes(product.name)) return false
  return products.some(p => {
    // 同一品类家族（如 西湖龙井 ↔ 茶叶）不算冲突
    if (product && productFamily(p) === productFamily(product)) return false
    if (s.includes(p.name)) return true
    return (p.keywords || []).some(k => k.length >= 2 && !GENERIC_WORDS.has(k) && s.includes(k))
  })
}

/** 无品类时取一个和画面/描述一致的花字：指令句不用，交给描述生成 */
function headlineFrom(v, fallback = 'AI 创意视频') {
  const t = plain(v.title || '')
  if (t && !INSTRUCTION.test(t)) return clipCaption(t, 16)
  return titleFromPrompt(v.prompt || '', fallback)
}

/** 简单的字符串哈希，用来稳定地挑文案，避免每次刷新都换一句 */
function hashOf(str = '') {
  // FNV-1a：相近的种子（同前缀、末位不同）也能均匀落到不同槽位
  let h = 2166136261
  for (const c of String(str)) {
    h ^= c.charCodeAt(0)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 把提示词拆成句子（字幕来源） */
function promptClauses(text = '') {
  return String(text || '')
    .split(/[，,。；;、！!？?\n·]/).map(s => s.trim()).filter(Boolean)
}

/** 按字符数截断字幕，并保证【】成对，避免半截高亮标记直接显示。
 * 超长时优先在标点处断句，避免把词/语义从中间切开的「断头文案」。 */
function clipCaption(s = '', n = 14) {
  const chars = Array.from(String(s))
  if (chars.length <= n) return String(s)
  let out = ''
  for (const ch of chars) {
    if (Array.from(out + ch).length > n) break
    out += ch
  }
  // 标点回退：最后一个句读位置若还保留 60% 以上内容，就在标点处收尾
  const cut = Math.max(out.lastIndexOf('，'), out.lastIndexOf('、'), out.lastIndexOf(' '), out.lastIndexOf('；'))
  if (cut >= Math.floor(n * 0.6)) out = out.slice(0, cut)
  const open = (out.match(/【/g) || []).length
  const close = (out.match(/】/g) || []).length
  if (open > close) out = out.slice(0, out.lastIndexOf('【'))
  return out.trim()
}

/** 按任务种子轮换素材顺序：同品类不同任务不再得到完全相同的镜头序列 */
function rotateBySeed(list = [], seed = '') {
  if (list.length <= 1) return list.slice()
  const k = hashOf(String(seed)) % list.length
  return list.map((_, i) => list[(i + k) % list.length])
}

/** 纯色渐变文字卡：提示词匹配不到任何实拍素材时使用，避免硬凑无关图片 */
function cardScene(kind, caption, i = 0) {
  const [a, b] = kind === '文旅' ? ['#dce9f2', '#6f8fae'] : ['#e6f0df', '#7f9e68']
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${135 + i * 20} .5 .5)"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#g)"/></svg>`
  return {
    img: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    card: true, fx: 'push', atmo: 'none', caption: clipCaption(caption, 16)
  }
}

/** 按提示词从全部模板镜头里挑画面（镜头级匹配）。
 * 1) 字幕与描述有 2 字以上重叠 → 只选这些镜头（不再一个模板关键词就把 4 张全带出）；
 * 2) 只有模板名命中 → 最多取 2 张代表镜头；
 * 3) 都不命中 → 返回空，由调用方出文字卡，绝不拿无关素材凑数。 */
function pickShots(prompt = '', kind = '助农', count = 4) {
  // 只拿「画面描述」去匹配，过滤掉“帮我生成一个视频”这类指令，避免指令词误命中模板名
  const p = userClauses(prompt).join('，')
  const grams = new Set(bigrams(p))
  if (!grams.size) return []
  const pool = []
  for (const t of templates) {
    if (t.kind !== kind) continue
    const nameHits = [...new Set(bigrams(t.name).filter(g => grams.has(g)))].length
    const kwHits = (t.keywords || []).filter(k => k.length >= 2 && p.includes(k))
    const sceneHits = []
    for (const s of t.scenes) {
      const cap = String(s.caption || '').replace(/[【】]/g, '')
      const overlap = [...new Set(bigrams(cap).filter(g => grams.has(g)))]
      if (!overlap.length) continue
      const pos = Math.min(...overlap.map(g => p.indexOf(g)))
      sceneHits.push({ s, score: overlap.length * 10 + nameHits, pos })
    }
    if (sceneHits.length) {
      pool.push(...sceneHits)
    } else if (nameHits || kwHits.length) {
      // 模板级命中但没有任何镜头字幕对得上：取 2 张代表画面，不再整组带入
      t.scenes.slice(0, 2).forEach((s, i) => pool.push({ s, score: nameHits * 6 + kwHits.length * 2 - i, pos: p.length + i }))
    }
  }
  if (!pool.length) return []
  pool.sort((a, b) => a.pos - b.pos || b.score - a.score)
  const seen = new Set(), out = []
  for (const { s } of pool) {
    if (seen.has(s.img)) continue
    seen.add(s.img)
    out.push(s)
    if (out.length >= count) break
  }
  return out
}

// —— 图生视频：抖音带货式分镜 ——
// 上传的图只当“产品特写”，其余镜头借最匹配模板的实拍素材（产地 / 过程 / 打包 / 下单引导），
// 这样成片是一条有节奏的助农宣传片，而不是一张图配几行字。
const IMAGE_COPY = {
  助农: {
    hooks: ['实物比图片【更好看】', '先看【品相】再说', '这个【细节】藏不住'],
    details: ['镜头怼近 【看得见的新鲜】', '细节拉满 【所见即所得】', '没有滤镜 【就是这个样子】']
  },
  文旅: {
    hooks: ['先看【实拍】不修图', '这个角度【随手出片】', '镜头里的【真实风景】'],
    details: ['镜头怼近 【细节满分】', '走近一点 【更出片】', '不加滤镜 【就这样美】']
  }
}

/** 上传图在片内的分配：按选择顺序轮流使用，最多 3 张；
 * 单张图允许出现 2 次（首尾呼应），多图时每张只出现一次，避免整条片都是同一张。 */
function stillSequence(sources = [], maxSlots = 2) {
  const list = [...new Set((sources || []).filter(Boolean))].slice(0, 3)
  if (!list.length) return []
  const out = list.slice(0, Math.max(1, maxSlots))
  if (out.length === 1) out.push(out[0])
  return out
}

/** 图生视频分镜：实拍镜头保留自己的字幕，上传图只承担钩子/CTA。
 * 不再用固定话术覆盖所有镜头，也不再拿无关素材补位。 */
function imageStoryboard(tpl, kind, seed, prompt = '', hasImage = true, sources = []) {
  const copy = IMAGE_COPY[kind] || IMAGE_COPY['助农']
  const h = hashOf(seed)
  const pickCopy = arr => arr[h % arr.length]
  const clauses = userClauses(prompt)
  const picks = pickShots(prompt, kind, 4)
  const slots = ['origin', 'point', 'process', 'care']
  const stills = hasImage ? stillSequence(sources, 3) : []
  const shots = []
  if (hasImage) {
    // 三张图时：首镜图1、中间实拍镜头换成图2、结尾图3，保证按上传顺序全部出镜
    if (stills[2] && picks.length > 1) picks[1] = { ...picks[1], still: true, img: stills[1] }
    shots.push({ still: true, img: stills[0] || '', slot: 'hook', tone: 'a', caption: clauses[0] ? clipCaption(clauses[0], 16) : pickCopy(copy.hooks), atmo: tpl.atmo, pos: '50% 45%' })
    if (picks.length) {
      picks.slice(0, 2).forEach((s, i) => shots.push({ ...s, slot: slots[i] }))
      shots.push({ still: true, img: stills[2] || stills[1] || stills[0] || '', slot: 'cta', tone: 'b', caption: clauses[1] ? clipCaption(clauses[1], 16) : pickCopy(copy.details), atmo: 'none', pos: '46% 42%' })
      picks.slice(2, 4).forEach((s, i) => shots.push({ ...s, slot: slots[i + 2] }))
    } else {
      // 没有任何实拍命中：其余描述用文字卡承接，绝不把同一张上传图连放两次
      clauses.slice(1, 4).forEach((c, i) => shots.push({ ...cardScene(kind, c, i), slot: slots[i] }))
    }
  } else {
    // 缩略图丢失的旧作品：不生成空镜头，只用命中提示词的实拍镜头/文字卡
    picks.forEach((s, i) => shots.push({ ...s, slot: slots[i] }))
    if (!shots.length) clauses.forEach((c, i) => shots.push({ ...cardScene(kind, c, i), slot: slots[i] }))
  }
  if (!shots.length) shots.push({ ...cardScene(kind, prompt || tpl.headline || 'AI 创意视频', 0), slot: 'hook' })
  return shots
}

/** 带品类的分镜：画面只用该品类素材，同一张图不重复使用。
 * 模板创作时沿用模板镜头的运镜/氛围，保留模板节奏；素材顺序按任务种子轮换，
 * 取景位也随种子变化，尽量在现有素材上做差异最大化。 */
function productStoryboard(p, override = null, prompt = '', allowStill = true, tpl = null, seed = '', usedImgs = [], sources = []) {
  const all = p.footage || []
  const used = new Set(usedImgs)
  const rotateOrdered = rotateBySeed(all, seed)
  // 跨任务优先挑没出现过的图；同品类全部用过后再回到轮换顺序
  const f = rotateOrdered.filter(x => !used.has(x)).concat(rotateOrdered.filter(x => used.has(x)))
  if (!f.length) return []
  const h = hashOf(seed)
  const originText = override?.origin ? String(override.origin).replace(/\s*·\s*/g, '') : ''
  const originLine = originText ? `来自【${originText}】的${p.name}` : p.originLine
  // 每个槽位在「主话术 + 扩展话术」里按种子挑一条，单品类可替换话术由 6 条增加到 14 条
  const pickLine = (slot, fallback) => rotateBySeed([fallback, ...(p.more?.[slot] || [])], `${seed}:${slot}`)[0]
  const lines = {
    hook: pickLine('hook', p.hook),
    origin: originLine,
    point: pickLine('point', p.point),
    process: pickLine('process', p.process),
    care: pickLine('care', p.care),
    cta: p.cta
  }
  const user = userClauses(prompt).filter(c => {
    // 描述里只有品名（如自动生成的标题「香蕉」）不构成画面信息，交给话术池补位
    const t = plain(c)
    return t && t !== p.name && !(p.keywords || []).includes(t)
  })

  if (!allowStill) {
    // 文生 / 模板：每个镜头各用一张不同素材（素材不足时按实际张数出片，不重复）
    const slots = f.length >= 4 ? ['hook', 'origin', 'process', 'cta'] : ['hook', 'origin', 'cta']
    // 用户描述随后覆盖对应槽位，保证「描述优先、话术补位」
    user.slice(0, slots.length).forEach((c, i) => { lines[slots[i]] = clipCaption(c, 16) })
    return f.slice(0, 4).map((img, i) => {
      const t = tpl?.scenes?.[i]
      return {
        img,
        slot: slots[Math.min(i, slots.length - 1)],
        fx: t?.fx || ['push', 'pan-r', 'pan-l', 'pull'][i % 4],
        atmo: t?.atmo || (i === 1 ? 'sun' : i === 0 ? p.atmo : 'none'),
        pos: t?.pos || FOCUS[(h + i) % FOCUS.length],
        caption: lines[slots[Math.min(i, slots.length - 1)]]
      }
    })
  }

  // 图生视频：上传图只做首尾两个“活照片”镜头（单张最多 2 次，多图按顺序各用一次）
  const midSlots = ['point', 'process', 'care']
  const rotated = rotateBySeed(midSlots, seed)
  const slots = ['origin', ...rotated]
  user.slice(0, slots.length).forEach((c, i) => { lines[slots[i]] = clipCaption(c, 16) })
  // 字幕池：槽位话术 + 扩展话术。素材多于槽位时依次取未用过的文案，
  // 避免 8 个镜头出现 5 条相同的「采摘过程和产品包装」。
  const capPool = [...new Set([
    lines.hook, lines.origin, lines.point, lines.process, lines.care, lines.cta,
    ...Object.values(p.more || {}).flat(), p.hook, p.point, p.process, p.care
  ].filter(Boolean))]
  const usedCaps = new Set([lines.hook, lines.cta])
  const mids = f.map((img, i) => {
    const slot = slots[i] || 'care'
    let caption = lines[slot] || p.cta
    if (usedCaps.has(caption)) {
      caption = rotateBySeed(capPool.filter(x => !usedCaps.has(x)), `${seed}:mid:${i}`)[0] || caption
    }
    usedCaps.add(caption)
    return {
      img,
      slot,
      fx: ['pan-r', 'push', 'pan-l', 'pull'][i % 4],
      atmo: i === 0 ? 'sun' : 'none',
      pos: FOCUS[(h + i) % FOCUS.length],
      caption
    }
  })
  const stills = allowStill ? stillSequence(sources, 3) : []
  // 三张图时把第二张放进中间镜头，首镜图1、结尾图3，全片按上传顺序出镜
  if (stills[2] && mids.length > 1) mids[1] = { ...mids[1], still: true, img: stills[1] }
  return [
    { still: true, img: stills[0] || '', slot: 'hook', tone: 'a', caption: lines.hook, atmo: p.atmo, pos: '50% 45%' },
    ...mids,
    { still: true, img: stills[2] || stills[1] || stills[0] || '', slot: 'cta', tone: 'b', caption: lines.cta, atmo: 'none', pos: '46% 55%' }
  ]
}

/** 模板镜头按种子换图：同一场景只从语义相同的备选图里挑，
 * 优先使用本品类历史任务没出现过的素材，避免跨任务撞图。 */
function templateScenes(tpl, seed = '', usedImgs = []) {
  const groups = footageAlts[tpl.id] || []
  const history = new Set(usedImgs)
  const picked = new Set()
  return tpl.scenes.map((s, i) => {
    const cands = [s.img, ...(groups[i] || [])].filter(Boolean)
    // 先避开历史任务用图，再避开本条片内已用图；都不满足时才允许重复
    const fresh = cands.filter(x => !history.has(x) && !picked.has(x))
    const inVideo = cands.filter(x => !picked.has(x))
    const pool = fresh.length ? fresh : (inVideo.length ? inVideo : cands)
    if (!pool.length) return s
    const img = pool[hashOf(`${seed}:${tpl.id}:${i}`) % pool.length]
    if (img) picked.add(img)
    return img && img !== s.img ? { ...s, img } : s
  })
}

/** 模板文案里的品类词 → 所选品名（如 农业技术科普「番茄增产」→「苹果增产」）；{品名} 同样替换 */
export function subjectText(tpl, product, text) {
  const t = String(text ?? '')
  if (!t) return t
  const name = product?.name || tpl?.subject || findProduct(tpl?.native?.[0])?.name || '农产品'
  let out = t.replace(/\{品名\}/g, name)
  if (product && tpl?.subject && product.name !== tpl.subject) out = out.split(tpl.subject).join(product.name)
  return out
}

/** 模板的分镜节拍：每个镜头的「画面」与「字幕」——视频模型按画面拍，文案模型按字幕的意思逐条写。
 * 预览、本地成片、真实生成三条链路共用，保证内容始终跟模板主题一致。 */
export function templateBeats(tpl, product = null, fills = {}) {
  const native = !product || !Array.isArray(tpl?.native) || tpl.native.includes(productFamily(product))
  return (tpl?.scenes || []).map(sc => {
    const cap = subjectText(tpl, product, (!native && sc.generic) || sc.caption)
    const fb = (!native && sc.genericFallback) || sc.fallback
    const filled = fillPlaceholders(cap, fills)
    const caption = plain(filled.missing.length ? subjectText(tpl, product, fb || cap.replace(/\{[^{}]+\}/g, '')) : filled.text)
    return { visual: subjectText(tpl, product, sc.visual || ''), caption }
  })
}

/** 根据视频记录生成可播放的分镜与抖音样式信息（模板 / 文生 / 图生 统一处理） */
export function videoView(v = {}) {
  const isTpl = v.type === '模板创作'
  const isImage = v.type === '图生视频'
  const script = v.script && typeof v.script === 'object' ? v.script : null
  const tpl = (isTpl && (findTemplate(v.template) || findTemplate(v.title)))
    || matchTemplate(`${v.prompt || ''}${v.title || ''}`, v.kind)
    || findTemplate(v.baseTemplate) || findTemplate(v.template) || findTemplate(v.title)
    || templates.find(t => t.kind === (v.kind || '助农'))
  const kind = v.kind || tpl.kind
  // 本地识别/用户选择优先；模型品类只在本地为空时参考，避免覆盖上传图识别结果
  let product = resolveProduct(v.productId, script?.product)
  // 文生视频：描述里点名了品类才按该品类出画面，不再猜测“时令鲜货”
  if (!product && !isTpl && !isImage && kind !== '文旅') {
    product = matchProductName(`${v.prompt || ''} ${v.title || ''}`)
  }
  const override = v.productOverride && typeof v.productOverride === 'object' ? v.productOverride : null
  const useProduct = !!(product && kind !== '文旅')
  const seed = v.storySeed || `${v.title || ''}${v.prompt || ''}`
  // 历史任务用过的图：同品类再次生成时优先换新图
  const usedImgs = Array.isArray(v.usedImgs) ? v.usedImgs : []
  // 上传图引用：新记录存 sourceImages（压缩后的 dataURL，可持久化），旧记录回退封面
  const sourceImages = Array.isArray(v.sourceImages) ? v.sourceImages.filter(Boolean) : []
  const sources = sourceImages.length ? [...new Set(sourceImages)].slice(0, 3) : (isImage && v.thumb ? [v.thumb] : [])
  const hasSources = sources.length > 0
  let scenes
  if (isTpl && tpl) {
    // 模板创作：字幕始终按模板的分镜节拍走（科普就是“第一招/第二招…”），不再被描述分句或带货话术顶掉
    const sub = t => subjectText(tpl, product, t)
    const native = !!(useProduct && Array.isArray(tpl.native) && tpl.native.includes(productFamily(product)))
    if (!useProduct || native || tpl.keepScenes) {
      // 所选品类就是模板实拍的品类（或模板画面与品类无关）：直接用模板自己的画面，图文完全对应
      scenes = templateScenes(tpl, seed, usedImgs).map(s => ({ ...s, caption: sub(s.caption), fallback: s.fallback && sub(s.fallback) }))
    } else if (tpl.layout === 'ecom' && !tpl.beatsAlways) {
      // 带货模板换了品类：用该品类实拍素材 + 该品类卖点话术
      scenes = productStoryboard(product, override, '', hasSources, tpl, seed, usedImgs, sources)
    } else {
      // 纪实/科普模板换了品类：画面换成该品类素材，字幕仍是模板的节拍（品类词替换成所选品名）
      scenes = productStoryboard(product, override, '', hasSources, tpl, seed, usedImgs, sources).map((s, i) => {
        const t = tpl.scenes[i]
        return t ? { ...s, slot: undefined, caption: sub(t.generic || t.caption), fallback: sub(t.genericFallback || t.fallback || '') || undefined } : s
      })
    }
  } else if (useProduct) {
    // 已识别品类：整条片子围绕这个农产品；文生视频没有上传图，用该品类实拍素材
    scenes = productStoryboard(product, override, v.prompt || v.title, hasSources, null, seed, usedImgs, sources)
  } else if (isImage && tpl) {
    // 没识别出品类（或文旅）：上传图 + 按提示词挑的实拍镜头；无缩略图时不生成空镜头
    scenes = imageStoryboard(tpl, kind, `${v.title || ''}${v.prompt || ''}`, v.prompt || v.title, hasSources, sources)
  } else {
    // 文生：字幕取自描述（过滤指令句），画面只取真正命中描述的镜头；
    // 一个都没命中时用文字卡，不借用无关模板素材
    const text = String(v.prompt || v.title || 'AI 创意视频')
    let caps = userClauses(text).slice(0, 4)
    if (!caps.length) caps = [titleFromPrompt(text)]
    const picks = pickShots(text, kind, 4)
    const textSlots = ['hook', 'origin', 'process', 'cta']
    if (picks.length) {
      scenes = picks.map((s, i) => ({
        ...s,
        slot: textSlots[i] || 'point',
        caption: clipCaption(i < caps.length ? caps[i] : s.caption, 14),
        grade: undefined
      }))
      // 描述句子多于命中镜头：多出的句子用文字卡承接，不配无关图
      for (let i = picks.length; i < caps.length; i++) {
        scenes.push({ ...cardScene(kind, caps[i], i), slot: textSlots[i] || 'care' })
      }
    } else {
      scenes = caps.map((c, i) => ({ ...cardScene(kind, c, i), slot: textSlots[i] || 'point' }))
    }
  }
  // 兜底：同一个视频里，非上传图镜头不允许重复用同一张照片；候选只来自本片已选画面
  {
    const used = new Set()
    const pool = scenes.filter(s => !s.still && s.img).map(s => s.img)
    scenes = scenes.map(s => {
      if (s.still || !s.img) return s
      if (!used.has(s.img)) { used.add(s.img); return s }
      const alt = pool.find(x => x && !used.has(x))
      if (!alt) return s
      used.add(alt)
      return { ...s, img: alt }
    })
  }
  // 无品类时的话题按描述生成，不再固定成「文旅/AI创作」而与画面无关
  const clauseTags = userClauses(v.prompt || v.title || '').slice(0, 2).map(c => plain(clipCaption(c, 6))).filter(Boolean)
  const localTags = [...new Set([kind, ...clauseTags, 'AI创作'])].slice(0, 3)
  let meta = useProduct    ? {
        name: v.title,
        layout: isTpl ? (v.layout || tpl?.layout || 'ecom') : 'ecom',
        // 带货模板（ecom）用品类花字；纪实/打卡模板保留模板自己的主题花字和账号（如茶园「一杯好茶 要等一整年」）
        headline: isTpl && (tpl?.layout !== 'ecom' || tpl?.beatsAlways) && !conflictsProduct(subjectText(tpl, product, tpl.headline), product)
          ? subjectText(tpl, product, tpl.headline)
          : product.headline,
        account: isTpl && tpl?.layout !== 'ecom' ? (tpl.account || product.account) : product.account,
        // 非带货模板用模板自己的话题（科普 → #农技知识），品类词换成所选品名
        tags: isTpl && (tpl?.layout !== 'ecom' || tpl?.beatsAlways)
          ? [...new Set([product.name, ...(tpl.tags || []).map(t => subjectText(tpl, product, t))])].slice(0, 3)
          : product.tags,
        // 科普等非带货模板不挂小黄车
        cart: isTpl && tpl?.noCart ? undefined : { title: `${product.name} · ${override?.spec || product.spec}`, price: override?.price || product.price },
        loc: override?.origin || product.origin,
        atmo: product.atmo,
        bgm: v.bgm || product.bgm
      }
    : (isTpl || isImage) && tpl
      ? {
          name: v.title,
          layout: v.layout || tpl.layout,
          // 图生视频不冒用模板的花字/账号/定位，避免“海边日落”配“青岛·崂山”
          headline: isTpl ? tpl.headline : headlineFrom(v, tpl.headline),
          account: isTpl ? tpl.account : '@乡韵智创',
          tags: isTpl ? tpl.tags : localTags,
          cart: isTpl ? tpl.cart : undefined,
          loc: isTpl ? tpl.loc : undefined,
          atmo: tpl.atmo,
          bgm: v.bgm || tpl.bgm
        }
      : {
          name: v.title,
          layout: v.layout || (kind === '文旅' ? 'vlog' : 'story'),
          headline: headlineFrom(v),
          account: '@乡韵智创',
          tags: localTags,
          cart: undefined,
          loc: undefined,
          atmo: tpl.atmo,
          bgm: v.bgm || tpl.bgm || '原创音乐'
        }
  // 大模型返回的文案：按「槽位」绑定到镜头，并做品类校验；冲突的文案回退到画面原有文案
  // 按模板节拍写的文案（script.beats）逐镜头对应，所有模板都可用；旧文案沿用原规则
  const beatScript = !!(script && script.beats && isTpl)
  const useScriptCopy = !!script && (beatScript || !isTpl || useProduct)
  const copyInfo = {
    source: useScriptCopy ? 'model' : (isTpl || isImage ? 'template' : 'local'),
    used: 0, dropped: 0, rejected: 0
  }
  if (useScriptCopy) {
    const raw = (script.captions || []).filter(Boolean)
    const safe = raw.map(c => {
      if (conflictsProduct(c, product)) { copyInfo.rejected++; return '' }
      return c
    })
    const bySlot = {}
    if (beatScript) {
      scenes = scenes.map((s, i) => (safe[i] ? { ...s, caption: clipCaption(safe[i], 18) } : s))
      copyInfo.used = Math.min(scenes.length, safe.filter(Boolean).length)
    } else scenes.forEach((s, i) => {
      const slot = s.slot || SLOT_ORDER[i] || 'point'
      const idx = SLOT_ORDER.indexOf(slot)
      const t = idx >= 0 ? safe[idx] : ''
      // 同槽位只取一次，避免文字卡与实拍镜头重复同一句
      if (t && !bySlot[slot]) bySlot[slot] = clipCaption(t, 18)
    })
    if (!beatScript) {
      scenes = scenes.map((s, i) => {
        const slot = s.slot || SLOT_ORDER[i] || 'point'
        return bySlot[slot] ? { ...s, caption: bySlot[slot] } : s
      })
      copyInfo.used = Object.keys(bySlot).length
    }
    copyInfo.dropped = Math.max(0, raw.length - copyInfo.used - copyInfo.rejected)
    // headline / tags 同样要过品类校验：模型说苹果、画面是香蕉时保留本地文案
    if (script.headline && !conflictsProduct(script.headline, product)) meta.headline = String(script.headline).trim()
    const tags = (script.tags || []).filter(t => t && !conflictsProduct(t, product))
    if (tags.length) meta.tags = tags
    const scriptProductOk = !script.product || !conflictsProduct(script.product, product)
    if (meta.cart) {
      meta.cart = {
        ...meta.cart,
        title: product ? `${product.name} · ${override?.spec || (scriptProductOk && script.spec) || product.spec}` : meta.cart.title,
        price: override?.price || (scriptProductOk && script.price) || meta.cart.price
      }
    }
  }
  // 用户改过的产地要落到“产地”那条字幕上（即使文案来自大模型）
  if (useProduct && override?.origin) {
    const originText = String(override.origin).replace(/\s*·\s*/g, '')
    const line = `来自【${originText}】的${product.name}`
    // 模板创作只改真正的“产地”镜头，不再把“第二招 定期查虫”这类节拍顶掉
    scenes = scenes.map((s, i) => ((isTpl ? s.slot : (s.slot || SLOT_ORDER[i])) === 'origin' ? { ...s, caption: line } : s))
  }
  // 模板创作选了农产品：把模板文案里的泛称替换成具体品类
  if (useProduct && isTpl) {
    scenes = scenes.map(s => ({
      ...s,
      caption: String(s.caption || '').replace(/时令鲜货|农产品|特色产品|好物/g, product.name)
    }))
  }
  // —— 模板占位（C-13）：填了才播具体数据，没填改用镜头上的定性 fallback，不编造数字 ——
  // 填充后再走品类校验，和模型文案用同一套规则
  const fills = v.placeholderValues && typeof v.placeholderValues === 'object' ? v.placeholderValues : {}
  const hasToken = t => String(t || '').includes('{')
  const filledText = (text, fallback = '') => {
    const raw = String(text || '')
    if (!hasToken(raw)) return raw
    const r = fillPlaceholders(raw, fills)
    return r.missing.length || !r.text ? String(fallback || '') : r.text
  }
  scenes = scenes.map(s => {
    if (!hasToken(s.caption)) return s
    let caption = filledText(s.caption, s.fallback)
    if (product && conflictsProduct(caption, product)) caption = s.fallback || ''
    return caption === s.caption ? s : { ...s, caption }
  })
  const filledHeadline = filledText(meta.headline, tpl?.fallbackHeadline || '')
  meta = {
    ...meta,
    headline: filledHeadline || String(tpl?.headline || meta.headline || '').replace(/\{[^{}]+\}/g, '').trim() || 'AI 创意视频',
    loc: filledText(meta.loc, ''),
    tags: (meta.tags || []).map(t => filledText(t, '')).filter(Boolean)
  }
  // —— 文旅模板的「名称 + 地址」选择：定位、话题、指定镜头的泛称都换成所选目的地 ——
  if (isTpl && kind === '文旅' && tpl?.picker) {
    const name = sanitizeFillValue(fills['景点'], 16, 'text')
    const addr = sanitizeFillValue(fills['地点'], 20, 'text')
    if (name || addr) {
      meta = {
        ...meta,
        loc: [name, String(addr).replace(/\s*·\s*/g, '')].filter(Boolean).join(' · '),
        tags: name ? [...new Set([name.replace(/\s+/g, ''), ...(meta.tags || [])])].slice(0, 3) : meta.tags
      }
    }
    const sub = tpl.picker.subjectIn
    if (name && sub && !useScriptCopy) {
      scenes = scenes.map((s, i) => (i === sub.scene && String(s.caption || '').includes(sub.from)
        ? { ...s, caption: String(s.caption).replace(sub.from, name) }
        : s))
    }
  }
  // 纯占位句全空时至少留一条兜底文案，避免整条片没有字幕
  if (scenes.length && !scenes.some(s => plain(s.caption))) {
    scenes = scenes.map((s, i) => (i === 0
      ? { ...s, caption: filledText(tpl?.fallbackCaption || '', '') || '记录这一刻' }
      : s))
  }
  return {
    kind, scenes, meta, copyInfo,
    palette: useProduct && product.palette ? product.palette : tpl.palette,
    // 真实接口生成的成片无法抽帧：没有上传图时宁可用渐变底，也不拿本地演示分镜冒充封面
    cover: v.thumb || (v.videoUrl ? '' : photo(scenes[0]?.img, true)),
    ratio: v.ratio || tpl.ratio || '9:16',
    duration: v.duration || tpl.duration || '15 秒',
    style: v.style || tpl.style || '清新自然',
    image: sources[0] || v.thumb || ''
  }
}
