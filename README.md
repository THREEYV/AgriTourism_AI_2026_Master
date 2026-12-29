# 乡韵智创 (XiangYun AI)

**面向乡旅营销传播的 AI 分析创作一体化平台**

## 下载 v1.0.0

| 版本 | 使用方式 |
| --- | --- |
| [Windows 安装版 · x64](https://github.com/THREEYV/AgriTourism_AI_2026_Master/releases/download/v1.0.0/XiangYun-Setup-1.0.0.exe) | 运行安装向导，可选择安装目录和创建桌面快捷方式 |
| [Windows 便携版 · x64](https://github.com/THREEYV/AgriTourism_AI_2026_Master/releases/download/v1.0.0/XiangYun-Portable-1.0.0.exe) | 双击启动，无需安装 |
| [Android APK](https://github.com/THREEYV/AgriTourism_AI_2026_Master/releases/download/v1.0.0/XiangYun-Android-1.0.0.apk) | Android 8.0 及以上，需使用较新的 Android System WebView |

[版本说明与文件校验值](https://github.com/THREEYV/AgriTourism_AI_2026_Master/releases/tag/v1.0.0) · [源码 ZIP](https://github.com/THREEYV/AgriTourism_AI_2026_Master/archive/refs/tags/v1.0.0.zip)

两个 Windows 包未使用商业代码签名证书。APK 使用独立发布密钥签名。Android 端使用内置网页和设备 WebView 本地存储，无法使用桌面端的本机代理。外部模型服务需要支持 HTTPS 和跨域访问。账号和作品不跨设备同步。

乡韵智创是一款面向农业产业发展与乡村文旅融合的AI智能服务平台，通过人工智能技术，为农业生产经营、乡村产业规划、文旅资源开发、品牌宣传及数字内容创作提供智能化支持。

## 功能特性

### 🌾 AI助农
- **行业分析**：农业产业发展顾问，提供种植业、林业、畜牧业、渔业等6大领域的专业分析
- **视频制作**：农产品品牌宣传、乡村丰收记录、农业企业形象等专属模板

### 🏞️ AI文旅
- **行业分析**：目的地文旅发展顾问，提供地域文化、自然资源、农旅融合等多维度分析
- **视频制作**：景区形象宣传、乡村旅游推广、地方美食介绍等文旅专属模板

### 🎬 AI视频创作
- 模板创作：丰富的助农和文旅专属视频模板
- 文生视频：通过文字描述生成宣传视频
- 图生视频：上传图片生成动态视频

### 🤖 模型服务中心
- 官方聚合服务：多模型统一入口
- 自定义API：支持OpenAI、Anthropic、DeepSeek等多种服务商

## 技术栈

- Vue 3 + Vite
- Vue Router（路由管理）
- Pinia（状态管理）
- Lucide Vue Next（图标库）
- Electron 桌面端使用 SQLite，网页版使用 LocalStorage

## 项目结构

```
src/
├── assets/          # 静态资源
├── components/      # 公共组件
├── layouts/         # 布局组件
├── views/           # 页面组件
│   ├── Home.vue           # 首页
│   ├── Agriculture.vue    # 助农（行业分析+视频制作）
│   ├── Tourism.vue        # 文旅（行业分析+视频制作）
│   ├── VideoStudio.vue    # 通用视频创作中心
│   ├── ModelCenter.vue    # 模型服务中心
│   ├── Profile.vue        # 个人中心
│   ├── Auth.vue           # 登录注册
│   └── Settings.vue       # 设置
├── router/          # 路由配置
├── stores/          # 状态管理
├── utils/           # 工具函数
└── mock/            # Mock数据
```

## 安装运行

推荐 Node.js 24。

```bash
# 安装依赖
npm install

# 构建并启动 SQLite 桌面版
npm run desktop

# 执行回归测试
npm test

# 启动网页版开发服务器
npm run dev

# 构建生产版本
npm run build

# 预览生产版本
npm run preview
```

## 构建发布包

Windows 上运行 npm run dist 构建 NSIS 安装版与便携版。运行 npm run apk 构建 Android 版，需要 JDK 17、Android SDK Platform 35、Build Tools 35.0.0 和 ANDROID_HOME。APK 构建使用项目 dist 内的静态资源。首次构建在当前用户的 %LOCALAPPDATA%\XiangYunSigning 建立签名密钥和受 Windows DPAPI 保护的密码。妥善保管密钥和密码，升级需沿用同一签名。更换电脑前请安全备份密钥及可恢复的密码，切勿提交到仓库。发布新版时同时更新 package.json 和 android/AndroidManifest.xml 中的版本号并递增 versionCode。

## 品牌信息

- **中文名称**：乡韵智创
- **英文名称**：XiangYun AI
- **品牌宣传语**：AI赋能乡村产业，智创农文旅新未来
- **主色调**：自然绿色
- **品牌定位**：东方文化底蕴与现代人工智能科技的融合

## 桌面数据和迁移

- Electron 主进程将数据保存在 app.getPath('userData') 目录下的 xiangyun.db 中。退出应用后再复制数据库备份。
- app_data 表按身份和业务类别保存 JSON，包括报告、视频记录、收藏和设置。普通云端作品保存播放地址。使用桌面端字幕配音时，合成文件另存于用户数据目录的 videos 子目录。删除作品记录不会自动删除该文件。API 配置使用 Electron safeStorage 加密，换系统或换 Windows 用户后可能需要重新配置密钥。
- 旧版模拟登录记录不再用于认证。升级后请注册新账号。原有分账号记录会保留在旧命名空间中，不根据手机号自动认领。旧版无归属共享记录保留在原处。

## 云账号与腾讯云短信（预留，默认关闭）

当前版本只使用本机认证。即使设置了云端地址也不会启用云功能。后续如需上线，先将 electron/features.json 中的 cloudAccounts 改为 true，再按下面的指南配置并重新构建。

[配置及部署指南](server/accounts/README.md)提供短信注册、验证码找回密码和跨设备账号同步的设置方法。网页和桌面端需指向同一个账号服务，未配置时继续使用离线账号。云账号只同步身份和昵称，作品等业务数据留在本机。

## 离线账号

- 注册使用中国大陆手机号作为本地标识，不发送短信，不核验号码所有权。密码为 10 至 128 位，包含字母和数字。用户表仅保存随机盐及 PBKDF2-HMAC-SHA256 验证值（600000 次迭代）。
- 连续输错 5 次后本机账号锁定 15 分钟。默认会话最多 12 小时，桌面端关闭应用即退出。勾选保持登录后最长 7 天，可在个人中心退出。注册时必须设置密保。旧账号登录后在「设置 → 账号安全」验证当前密码并补设。忘记密码时选择原问题、填写答案并重置密码。答案忽略首尾空白与英文字母大小写，连续 5 次错误锁定密保验证 15 分钟。
- 游客可临时体验创作，刷新或登录后临时作品不保留。个人中心、模型配置和设置需要登录。
- 网页版需通过 HTTPS 或 localhost 使用账号功能。网页数据保存在当前浏览器，与桌面版互不相通。能修改浏览器存储的人也能修改本地身份，网页账号不能用于服务端授权。请勿在共享设备上保存密钥。外部模型调用可能产生费用。

## 许可证

MIT License

## 视频创作与模型配置

- 运行 `npm ci` 后使用 `npm run desktop` 启动桌面端，使用 `npm test` 执行离线测试。
- 从助农或文旅的「视频制作」进入，或打开「AI 视频创作」。未配置模型时，可以用本机素材、文字和上传图片生成预览，在作品详情中导出纯净版或带货版。导出格式由当前浏览器的 MediaRecorder 支持情况决定。
- 「模型服务中心」分别保存文本、视频、语音配置。关闭隐私设置中的模型请求后，三类模型均停用。Windows 版使用账号隔离的 SQLite 和系统凭据加密保存模型设置。
- 视频配置检查不发起付费任务。真实生成会把提示词、所选参考图发送给用户配置的服务商；字幕配音还会把字幕提交给语音服务。旧配置若走第三方网关，请在视频配置中明确选择对应协议。
- 桌面端字幕配音使用 `resources/ffmpeg` 中的 Windows x64 工具。来源和许可见同目录说明。发布二进制前应核验随附构建及其对应源码的分发条件。网页与 Android 没有桌面配音桥。
