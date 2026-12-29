// 农产品目录：图生视频先识别上传图片里的品类，再套用该品类的文案、价格和小黄车
// hue：该品类在色环上的主色调（0-360），用于按图片颜色兜底识别；null 表示只靠文字命中
export const products = [
  {
    id: 'banana',
    name: '香蕉',
    emoji: '🍌',
    keywords: ['香蕉', '芭蕉', 'banana'],
    hue: 52,
    spec: '5斤装',
    price: '19.9',
    origin: '广西 · 浦北',
    palette: ['#f2ecc0', '#c9a63c'],
    headline: '软糯拉丝\n甜到心尖',
    hook: '这香蕉【软糯到拉丝】',
    originLine: '来自【广西浦北】的香蕉',
    point: '【自然熟】才有的甜',
    process: '山里人【当天现摘】',
    care: '每一挂都【精挑细选】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['剥开就【香气扑鼻】', '熟透的香蕉【才够甜】'],
      point: ['【皮薄肉厚】不塞牙', '甜度【刚刚好】'],
      process: ['从树上【直接装箱】', '一挂一挂【现砍现发】'],
      care: ['坏果【包赔】不扯皮', '熟度不合适【也能赔】']
    },
    tags: ['香蕉', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻快民谣',
    atmo: 'sun',
    footage: ['samples/agri-banana/1.jpg', 'samples/agri-banana/2.jpg', 'samples/agri-banana/3.jpg', 'samples/agri-banana/4.jpg', 'samples/agri-banana/banana-origin-01.jpg', 'samples/agri-banana/banana-origin-02.jpg', 'samples/agri-banana/banana-origin-03.jpg', 'samples/agri-banana/banana-process-01.jpg', 'samples/agri-banana/banana-close-01.jpg', 'samples/agri-banana/banana-close-02.jpg', 'samples/agri-banana/banana-close-03.jpg']
  },
  {
    id: 'apple',
    name: '苹果',
    emoji: '🍎',
    keywords: ['苹果', '红富士', 'apple'],
    hue: 357,
    spec: '5斤装',
    price: '29.9',
    origin: '陕西 · 洛川',
    palette: ['#f3d6cf', '#b9433c'],
    headline: '咬一口\n满嘴爆汁！',
    hook: '这个苹果【脆到爆汁】',
    originLine: '来自【陕西洛川】的苹果',
    point: '【冰糖心】看得见',
    process: '果园现摘【当天发货】',
    care: '坏果【包赔】放心拍',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['咬下去【咔嚓一声】', '苹果还是【脆的香】'],
      point: ['果肉【细嫩不渣】', '甜中带一点【果酸】'],
      process: ['树上【现摘现装】', '清晨采摘【锁住水分】'],
      care: ['大小不符【也能退】', '一箱一箱【人工挑果】']
    },
    tags: ['苹果', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻快民谣',
    atmo: 'none',
    footage: ['samples/agri-apple/1.jpg', 'samples/agri-apple/2.jpg', 'samples/agri-apple/3.jpg', 'samples/agri-apple/4.jpg', 'samples/agri-apple/apple-origin-01.jpg', 'samples/agri-apple/apple-origin-02.jpg', 'samples/agri-apple/apple-origin-03.jpg', 'samples/agri-apple/apple-origin-04.jpg', 'samples/agri-apple/apple-origin-05.jpg', 'samples/agri-apple/apple-process-01.jpg', 'samples/agri-apple/apple-pack-01.jpg', 'samples/agri-apple/apple-close-01.jpg']
  },
  {
    id: 'kiwi',
    name: '猕猴桃',
    emoji: '🥝',
    keywords: ['猕猴桃', '奇异果', 'kiwi'],
    hue: 95,
    spec: '24枚装',
    price: '39.9',
    origin: '陕西 · 眉县',
    palette: ['#e3ecc8', '#7f9b3f'],
    headline: '切开是\n红心的！',
    hook: '切开竟然是【红心】',
    originLine: '来自【秦岭北麓】的猕猴桃',
    point: '酸甜比【刚刚好】',
    process: '现摘现发【锁住新鲜】',
    care: '坏果包赔【放心下单】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['毛茸茸外表【红心内里】', '这颗猕猴桃【会流蜜】'],
      point: ['果心【软糯化口】', '一口【爆汁】不涩'],
      process: ['果园【当天采摘】', '一颗颗【手工分拣】'],
      care: ['软硬不合适【包售后】', '收到【先挑软的吃】']
    },
    tags: ['猕猴桃', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻松流行',
    atmo: 'none',
    footage: ['samples/agri-kiwi/1.jpg', 'samples/agri-kiwi/2.jpg', 'samples/agri-kiwi/3.jpg', 'samples/agri-kiwi/4.jpg', 'samples/agri-kiwi/kiwi-close-01.jpg', 'samples/agri-kiwi/kiwi-close-02.jpg', 'samples/agri-kiwi/kiwi-close-03.jpg', 'samples/agri-kiwi/kiwi-close-04.jpg', 'samples/agri-kiwi/kiwi-close-05.jpg', 'samples/agri-kiwi/kiwi-close-06.jpg', 'samples/agri-kiwi/kiwi-close-07.jpg']
  },
  {
    id: 'peach',
    name: '水蜜桃',
    emoji: '🍑',
    keywords: ['水蜜桃', '蜜桃', '桃子', '桃', 'peach'],
    hue: 8,
    spec: '5斤装',
    price: '19.9',
    origin: '山东 · 蒙阴',
    palette: ['#f9dcd6', '#d97a68'],
    headline: '一掐\n一兜水！',
    hook: '一掐就是【一兜水】',
    originLine: '来自【山东蒙阴】的水蜜桃',
    point: '【软糯多汁】不塞牙',
    process: '凌晨现摘【当天冷链】',
    care: '坏果包赔【安心下单】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['轻轻一撕【皮就掉了】', '这桃子【甜得流汁】'],
      point: ['果肉【细腻化渣】', '熟透的桃【才够香】'],
      process: ['树下【现摘现装】', '一筐筐【人工选果】'],
      care: ['碰伤【也包赔】', '按成熟度【分箱发】']
    },
    tags: ['水蜜桃', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻松流行',
    atmo: 'sun',
    footage: ['samples/agri-live/1.jpg', 'samples/agri-live/2.jpg', 'samples/agri-live/3.jpg', 'samples/agri-live/4.jpg', 'samples/agri-live/peach-origin-01.jpg', 'samples/agri-live/peach-origin-02.jpg', 'samples/agri-live/peach-origin-03.jpg', 'samples/agri-live/peach-origin-04.jpg', 'samples/agri-live/peach-origin-05.jpg', 'samples/agri-live/peach-origin-06.jpg', 'samples/agri-live/peach-close-01.jpg', 'samples/agri-live/peach-close-02.jpg']
  },
  {
    id: 'tomato',
    name: '番茄',
    emoji: '🍅',
    keywords: ['番茄', '西红柿', 'tomato'],
    hue: 3,
    spec: '3斤装',
    price: '12.9',
    origin: '山东 · 寿光',
    palette: ['#f6cfc4', '#c0392b'],
    headline: '沙瓤\n才是灵魂',
    hook: '掰开全是【沙瓤】',
    originLine: '来自【山东寿光】的番茄',
    point: '【自然熟】才有沙瓤',
    process: '大棚现摘【当天发出】',
    care: '不催熟【不打蜡】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['这番茄【生吃都甜】', '一刀切下【沙沙的】'],
      point: ['【不催熟】才有味', '炒蛋【特别出沙】'],
      process: ['藤上【红一个摘一个】', '清晨摘【带着露水】'],
      care: ['软硬【按需发货】', '坏果【照价赔】']
    },
    tags: ['番茄', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '活力节拍',
    atmo: 'none',
    // agri-tech/2.jpg 实为柑橘取样照，不属于番茄，移除以避免张冠李戴
    footage: ['samples/agri-tech/1.jpg', 'samples/agri-tech/3.jpg', 'samples/agri-tech/4.jpg', 'samples/agri-tech/tomato-origin-01.jpg', 'samples/agri-tech/tomato-origin-02.jpg', 'samples/agri-tech/tomato-origin-03.jpg', 'samples/agri-tech/tomato-process-01.jpg', 'samples/agri-tech/tomato-close-01.jpg', 'samples/agri-tech/tomato-close-02.jpg', 'samples/agri-tech/tomato-close-03.jpg', 'samples/agri-tech/tomato-close-04.jpg']
  },
  {
    id: 'orange',
    name: '柑橘',
    emoji: '🍊',
    keywords: ['柑橘', '橘子', '橙子', '橙', '砂糖橘', 'orange'],
    hue: 32,
    spec: '5斤装',
    price: '24.9',
    origin: '江西 · 赣南',
    palette: ['#fbe2bd', '#d98a2b'],
    headline: '皮薄\n汁多',
    hook: '皮薄到【一剥就开】',
    originLine: '来自【江西赣南】的柑橘',
    point: '【化渣】才叫甜',
    process: '产地现摘【当天打包】',
    care: '坏果【包赔】放心拍',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['一掰【汁水直冒】', '这橘子【甜过初恋】'],
      point: ['果肉【细嫩无渣】', '酸甜【很清爽】'],
      process: ['山上【现摘现运】', '一筐筐【人工分拣】'],
      care: ['大小【可选】', '酸了【也算我们的】']
    },
    tags: ['柑橘', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻快民谣',
    atmo: 'sun',
    footage: ['samples/agri-citrus/1.jpg', 'samples/agri-citrus/2.jpg', 'samples/agri-citrus/3.jpg', 'samples/agri-citrus/4.jpg', 'samples/agri-citrus/orange-origin-01.jpg', 'samples/agri-citrus/orange-origin-02.jpg', 'samples/agri-citrus/orange-origin-03.jpg', 'samples/agri-citrus/orange-origin-04.jpg', 'samples/agri-citrus/orange-origin-05.jpg', 'samples/agri-citrus/orange-origin-06.jpg', 'samples/agri-citrus/orange-origin-07.jpg', 'samples/agri-citrus/orange-close-01.jpg']
  },
  {
    id: 'rice',
    name: '大米',
    emoji: '🌾',
    keywords: ['大米', '稻米', '水稻', '新米', 'rice'],
    hue: null,
    spec: '10斤装',
    price: '49.9',
    origin: '中国 · 稻乡',
    palette: ['#f2ead2', '#c8a663'],
    headline: '新米\n就是香',
    hook: '新米下锅【满屋香】',
    originLine: '来自【中国稻乡】的新米',
    point: '【当季新米】才够香',
    process: '收割烘干【当天入仓】',
    care: '每一袋都【真空锁鲜】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['一开袋【就是米香】', '今年的【新米到了】'],
      point: ['米粒【饱满透亮】', '煮粥【一层米油】'],
      process: ['稻田【现割现烘】', '低温【锁住米香】'],
      care: ['破损【包退换】', '按需【分袋装】']
    },
    tags: ['大米', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '温暖弦乐',
    atmo: 'sun',
    footage: ['samples/agri-harvest/1.jpg', 'samples/agri-harvest/2.jpg', 'samples/agri-harvest/3.jpg', 'samples/agri-harvest/4.jpg', 'samples/agri-harvest/rice-origin-01.jpg', 'samples/agri-harvest/rice-origin-02.jpg', 'samples/agri-harvest/rice-process-01.jpg', 'samples/agri-harvest/rice-process-02.jpg', 'samples/agri-harvest/rice-pack-01.jpg']
  },
  {
    id: 'tea',
    name: '茶叶',
    emoji: '🍵',
    keywords: ['茶叶', '绿茶', '红茶', '岩茶', '茶', 'tea'],
    hue: 110,
    spec: '250g',
    price: '88',
    origin: '中国 · 茶山',
    palette: ['#dfe9cf', '#6f8a45'],
    headline: '一杯\n春山',
    hook: '一杯【春茶】醒过来',
    originLine: '来自【中国茶山】的茶',
    point: '【手工采制】不将就',
    process: '清明前【手工采摘】',
    care: '每一罐都【原产地封装】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['开罐【满室茶香】', '这泡茶【回甘很久】'],
      point: ['一芽一叶【都讲究】', '茶汤【清亮见底】'],
      process: ['清晨【上山采茶】', '当天【摊青炒制】'],
      care: ['不满意【包退】', '密封罐【锁住香气】']
    },
    tags: ['茶叶', '助农', '产地直发'],
    account: '@乡韵助农',
    bgm: '古琴清音',
    atmo: 'none',
    footage: ['samples/agri-tea/1.jpg', 'samples/agri-tea/2.jpg', 'samples/agri-tea/3.jpg', 'samples/agri-tea/4.jpg', 'samples/agri-tea/tea-origin-01.jpg', 'samples/agri-tea/tea-origin-02.jpg', 'samples/agri-tea/tea-origin-03.jpg', 'samples/agri-tea/tea-process-01.jpg', 'samples/agri-tea/tea-process-02.jpg', 'samples/agri-tea/tea-process-03.jpg', 'samples/agri-tea/tea-process-04.jpg', 'samples/agri-tea/tea-pack-01.jpg']
  },
  {
    id: 'fresh',
    name: '时令鲜货',
    emoji: '🧺',
    keywords: [],
    hue: null,
    spec: '5斤装',
    price: '29.9',
    origin: '当季产地',
    palette: ['#e2ead8', '#7d9464'],
    headline: '产地好货\n新鲜直达',
    hook: '产地直发【看得见的新鲜】',
    originLine: '来自【产地直发】的时令鲜货',
    point: '【当季现摘】才够鲜',
    process: '农户【当天打包】',
    care: '每一份都【精挑细选】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['带着露水【就发走】', '今早【刚从地里摘】'],
      point: ['不打蜡【不泡药】', '个头【均匀水灵】'],
      process: ['地里【现摘现装】', '一筐筐【人工挑】'],
      care: ['坏果【包赔】', '按份【足斤足两】']
    },
    tags: ['助农', '时令鲜货', '产地直发'],
    account: '@乡韵助农',
    bgm: '轻快民谣',
    atmo: 'none',
    footage: ['samples/agri-fresh/1.jpg', 'samples/agri-fresh/2.jpg', 'samples/agri-fresh/3.jpg', 'samples/agri-fresh/4.jpg', 'samples/agri-fresh/fresh-pack-01.jpg', 'samples/agri-fresh/fresh-pack-02.jpg', 'samples/agri-fresh/fresh-pack-03.jpg', 'samples/agri-fresh/fresh-pack-04.jpg', 'samples/agri-fresh/fresh-pack-05.jpg', 'samples/agri-fresh/fresh-pack-06.jpg', 'samples/agri-fresh/fresh-pack-07.jpg', 'samples/agri-fresh/fresh-close-01.jpg']
  },
  {
    id: 'milk',
    name: '草原牛奶',
    emoji: '🥛',
    keywords: ['牛奶', '鲜奶', '纯奶', 'milk'],
    hue: null,
    spec: '250ml×12盒',
    price: '59.9',
    origin: '内蒙古 · 锡林郭勒',
    palette: ['#e6f0de', '#6f9f6c'],
    headline: '这些牛\n每天爬山吃草',
    hook: '这杯奶【来自大草原】',
    originLine: '来自【内蒙古锡林郭勒】的牛奶',
    point: '【放养吃草】奶香更浓',
    process: '当天挤奶【当天灌装】',
    care: '每一批都【可追溯】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['一口下去【奶香十足】', '草原上的牛【吃的是鲜草】'],
      point: ['【生牛乳】一种配料', '蛋白含量【看得见】'],
      process: ['牧场【直供】不过手', '全程【冷链】送到家'],
      care: ['每头牛都有【身份证】', '喝着不满意【包退】']
    },
    tags: ['草原牛奶', '生态养殖', '助农'],
    account: '@草原牧场阿木',
    bgm: '田园清晨',
    atmo: 'sun',
    footage: ['samples/agri-ranch/1.jpg', 'samples/agri-ranch/2.jpg', 'samples/agri-ranch/3.jpg', 'samples/agri-ranch/4.jpg']
  },
  {
    id: 'beef',
    name: '草饲牛肉',
    emoji: '🐂',
    keywords: ['牛肉', '牛排', '牦牛', 'beef'],
    hue: null,
    spec: '2斤装',
    price: '128',
    origin: '内蒙古 · 呼伦贝尔',
    palette: ['#e6ead8', '#7d8f55'],
    headline: '吃草长大的牛\n肉才这么香',
    hook: '散养【吃草长大】的牛',
    originLine: '来自【内蒙古呼伦贝尔】的牛肉',
    point: '肉质【紧实有嚼劲】',
    process: '现杀现分割【冷链直发】',
    care: '每一头都【可追溯】',
    cta: '点下方【小黄车】带走',
    more: {
      hook: ['每天走【十几里】吃草', '草原散养【不圈不催】'],
      point: ['炖一锅【满屋飘香】', '雪花纹路【清清楚楚】'],
      process: ['牧场【直发】不过手', '真空包装【锁住鲜】'],
      care: ['不满意【包退】', '每头牛都有【身份证】']
    },
    tags: ['草饲牛肉', '生态养殖', '助农'],
    account: '@草原牧场阿木',
    bgm: '田园清晨',
    atmo: 'sun',
    footage: ['samples/agri-ranch/1.jpg', 'samples/agri-ranch/3.jpg', 'samples/agri-ranch/2.jpg', 'samples/agri-ranch/4.jpg']
  }
]

// —— 细分品种：继承基础品类的素材与话术，只换品名、产地、规格、价格 ——
// 模板里的「茶叶品种」「作物品种」等下拉选项来自这里；不参与上传图识别（只认基础品类）
const VARIANTS = [
  // 茶叶
  { id: 'tea-longjing', of: 'tea', name: '西湖龙井', origin: '浙江 · 杭州西湖', spec: '250g 罐装', price: '168', keywords: ['龙井'] },
  { id: 'tea-dahongpao', of: 'tea', name: '武夷大红袍', origin: '福建 · 武夷山', spec: '250g 礼盒', price: '198', keywords: ['大红袍', '武夷'] },
  { id: 'tea-tieguanyin', of: 'tea', name: '安溪铁观音', origin: '福建 · 安溪', spec: '250g 罐装', price: '128', keywords: ['铁观音'] },
  { id: 'tea-maojian', of: 'tea', name: '信阳毛尖', origin: '河南 · 信阳', spec: '250g 罐装', price: '98', keywords: ['毛尖'] },
  { id: 'tea-maofeng', of: 'tea', name: '黄山毛峰', origin: '安徽 · 黄山', spec: '250g 罐装', price: '118', keywords: ['毛峰'] },
  { id: 'tea-puer', of: 'tea', name: '云南普洱', origin: '云南 · 普洱', spec: '357g 茶饼', price: '158', keywords: ['普洱'] },
  { id: 'tea-anjibai', of: 'tea', name: '安吉白茶', origin: '浙江 · 安吉', spec: '250g 罐装', price: '138', keywords: ['白茶', '安吉'] },
  // 大米
  { id: 'rice-wuchang', of: 'rice', name: '五常大米', origin: '黑龙江 · 五常', spec: '10斤装', price: '69.9', keywords: ['五常', '稻花香'] },
  { id: 'rice-panjin', of: 'rice', name: '盘锦蟹田米', origin: '辽宁 · 盘锦', spec: '10斤装', price: '59.9', keywords: ['盘锦', '蟹田'] },
  { id: 'rice-wannian', of: 'rice', name: '万年贡米', origin: '江西 · 万年', spec: '5斤装', price: '49.9', keywords: ['贡米', '万年'] },
  { id: 'rice-xiangshui', of: 'rice', name: '响水大米', origin: '黑龙江 · 宁安', spec: '10斤装', price: '79.9', keywords: ['响水'] }
]
const compact = s => String(s || '').replace(/\s*·\s*/g, '')
for (const v of VARIANTS) {
  const base = products.find(p => p.id === v.of)
  if (!base) continue
  products.push({
    ...base,
    id: v.id,
    variantOf: base.id,
    name: v.name,
    keywords: [v.name, ...(v.keywords || [])],
    hue: null,
    origin: v.origin,
    spec: v.spec,
    price: v.price,
    originLine: `来自【${compact(v.origin)}】的${v.name}`,
    tags: [v.name, ...base.tags.filter(t => t !== base.name)].slice(0, 3)
  })
}

/** 基础品类（上传图识别、图生视频下拉框用） */
export const baseProducts = products.filter(p => !p.variantOf)
/** 同一品类家族（细分品种与其基础品类互不视为冲突） */
export const productFamily = p => (p ? p.variantOf || p.id : '')

export const findProduct = id => products.find(p => p.id === id) || null

/** 按模型返回的品类名匹配目录；匹配不到返回 null，不再落到“时令鲜货” */
export function matchProductName(name) {
  const s = String(name || '').trim()
  if (!s) return null
  return products.find(p => p.name === s) || products.find(p => p.keywords.some(k => s.includes(k))) || null
}

/**
 * 统一的品类决策：本地识别/用户选择优先，模型品类只在本地为空时参考。
 * 这样上传图识别到的品类不会被大模型文案改写，避免“图是香蕉、片是苹果”。
 */
export function resolveProduct(id, modelName) {
  return findProduct(id) || matchProductName(modelName)
}
