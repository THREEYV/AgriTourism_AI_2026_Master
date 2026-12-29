本地字体（替代原来在线加载的 Google Fonts，启动时不再依赖外网）
- DMSans-latin.woff2：DM Sans（可变字重 400–700，opsz 14），仅保留拉丁字符。许可：SIL OFL 1.1，见 OFL-DMSans.txt
- NotoSansSC-common.woff2：Noto Sans SC（可变字重 400–800），保留 GB2312 全部 6763 个常用汉字 + 项目源码中出现的所有字符 + 中文标点。
  许可：SIL OFL 1.1，见 OFL-NotoSansSC.txt。不在字库里的生僻字会自动用系统字体显示。
来源：https://github.com/google/fonts （ofl/dmsans、ofl/notosanssc），用 fontTools 裁剪。
