// 实拍素材池：按模板目录 + 镜头语义分组，供 videoView 在种子/历史去重时换图。
// 每组只放与对应镜头语义一致的图（同一用途层），避免“换图后文不对画”。
// 新增图片均为 Unsplash License（可商用），来源与作者见 src/assets/footage/CREDITS.md。
const P = (folder, names) => names.map(n => `samples/${folder}/${n}`)

export const footageAlts = {
  // 景区：云海/山景 → 古建 → 石阶 → 日落（首尾共享风景层）
  'tour-laoshan': [
    P('tour-laoshan', ['laoshan-scenery-01.jpg', 'laoshan-scenery-02.jpg', 'laoshan-scenery-03.jpg', 'laoshan-scenery-04.jpg']),
    P('tour-laoshan', ['laoshan-culture-01.jpg']),
    [],
    P('tour-laoshan', ['laoshan-scenery-01.jpg', 'laoshan-scenery-02.jpg', 'laoshan-scenery-03.jpg', 'laoshan-scenery-04.jpg'])
  ],
  // 乡村：村口/田园 → 农家体验 → 篝火聚会 → 价格收尾
  'tour-rural': [
    P('tour-rural', ['rural-street-01.jpg', 'rural-street-02.jpg', 'rural-culture-01.jpg', 'rural-culture-02.jpg']),
    P('tour-rural', ['rural-culture-01.jpg', 'rural-culture-02.jpg', 'rural-culture-03.jpg', 'rural-culture-04.jpg']),
    P('tour-rural', ['rural-culture-01.jpg', 'rural-culture-02.jpg', 'rural-culture-03.jpg', 'rural-culture-04.jpg']),
    P('tour-rural', ['rural-street-01.jpg', 'rural-street-02.jpg'])
  ],
  // 美食：备料 → 手艺 → 入口 → 人均（全部用美食/后厨层）
  'tour-food': [
    P('tour-food', ['food-food-01.jpg', 'food-food-02.jpg', 'food-food-03.jpg', 'food-food-04.jpg', 'food-culture-01.jpg']),
    P('tour-food', ['food-food-02.jpg', 'food-food-03.jpg', 'food-food-05.jpg', 'food-food-06.jpg']),
    P('tour-food', ['food-food-01.jpg', 'food-food-04.jpg', 'food-food-05.jpg', 'food-food-07.jpg']),
    P('tour-food', ['food-food-06.jpg', 'food-food-07.jpg', 'food-culture-01.jpg'])
  ],
  // 非遗：刺绣/手作 → 作品 → 舞台 → 传承
  'tour-heritage': [
    P('tour-heritage', ['heritage-culture-01.jpg', 'heritage-culture-02.jpg', 'heritage-culture-03.jpg']),
    P('tour-heritage', ['heritage-culture-02.jpg', 'heritage-culture-04.jpg', 'heritage-culture-05.jpg']),
    P('tour-heritage', ['heritage-culture-06.jpg', 'heritage-culture-07.jpg', 'heritage-night-01.jpg']),
    P('tour-heritage', ['heritage-culture-01.jpg', 'heritage-culture-04.jpg', 'heritage-culture-07.jpg'])
  ],
  // 城市：天际线/交通保持固定，老街与夜景用新增图
  'tour-city': [
    [],
    [],
    P('tour-city', ['city-street-01.jpg', 'city-street-02.jpg', 'city-culture-01.jpg']),
    P('tour-city', ['city-night-01.jpg', 'city-night-02.jpg', 'city-night-03.jpg', 'city-night-04.jpg', 'city-night-05.jpg'])
  ],
  // 节庆：花灯/舞龙/美食/元宵，全部用灯会夜景层
  'tour-festival': [
    P('tour-festival', ['festival-night-01.jpg', 'festival-night-02.jpg', 'festival-night-03.jpg', 'festival-night-04.jpg']),
    P('tour-festival', ['festival-night-03.jpg', 'festival-night-04.jpg', 'festival-night-05.jpg', 'festival-night-06.jpg']),
    P('tour-festival', ['festival-night-05.jpg', 'festival-night-06.jpg', 'festival-night-07.jpg']),
    P('tour-festival', ['festival-night-07.jpg', 'festival-night-08.jpg', 'festival-night-01.jpg'])
  ],
  // 研学：走进乡村 → 田间课堂 → 手工课堂 → 收获 → 森林课堂（5 镜）
  'tour-study': [
    P('tour-study', ['study-scenery-02.jpg', 'study-street-01.jpg', 'study-street-02.jpg', 'study-street-03.jpg']),
    P('tour-study', ['study-culture-01.jpg', 'study-culture-02.jpg', 'study-street-01.jpg']),
    P('tour-study', ['study-culture-02.jpg', 'study-culture-03.jpg']),
    P('tour-study', ['study-street-02.jpg', 'study-street-03.jpg', 'study-culture-01.jpg']),
    P('tour-study', ['study-scenery-02.jpg', 'study-street-01.jpg', 'study-street-03.jpg'])
  ],
  // 夜游：入夜 → 灯笼长廊 → 船游 → 夜市，全部为夜景层
  'tour-night': [
    P('tour-night', ['night-night-01.jpg', 'night-night-02.jpg', 'night-night-03.jpg', 'night-street-01.jpg']),
    P('tour-night', ['night-night-02.jpg', 'night-night-03.jpg', 'night-night-04.jpg', 'night-night-05.jpg']),
    P('tour-night', ['night-night-05.jpg', 'night-night-06.jpg', 'night-culture-01.jpg']),
    P('tour-night', ['night-night-01.jpg', 'night-night-04.jpg', 'night-night-06.jpg', 'night-street-01.jpg'])
  ],
  // 自驾：山海公路 → 弯道 → 观景台 → 收藏路线 → 在路上（5 镜）
  'tour-drive': [
    P('tour-drive', ['drive-scenery-01.jpg']),
    P('tour-drive', ['drive-street-01.jpg', 'drive-street-02.jpg', 'drive-street-03.jpg']),
    P('tour-drive', ['drive-street-03.jpg', 'drive-street-04.jpg', 'drive-street-05.jpg', 'drive-culture-01.jpg']),
    P('tour-drive', ['drive-street-02.jpg', 'drive-street-04.jpg', 'drive-culture-02.jpg']),
    P('tour-drive', ['drive-scenery-01.jpg', 'drive-street-01.jpg', 'drive-street-05.jpg'])
  ]
}
