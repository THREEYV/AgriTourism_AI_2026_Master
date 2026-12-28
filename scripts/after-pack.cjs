// 仅使用本地资源工具写入 Windows 应用图标和版本信息。
const fs = require('node:fs')
const path = require('node:path')
const { NtExecutable, NtExecutableResource, Data, Resource } = require('resedit')

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return
  const { productFilename, version } = context.packager.appInfo
  const filename = productFilename + '.exe'
  const file = path.join(context.appOutDir, filename)
  const icon = path.join(context.packager.projectDir, 'electron', 'icon.ico')
  const exe = NtExecutable.from(fs.readFileSync(file), { ignoreCert: true })
  const res = NtExecutableResource.from(exe)
  const icons = Data.IconFile.from(fs.readFileSync(icon)).icons.map(item => item.data)
  const groups = Resource.IconGroupEntry.fromEntries(res.entries)
  if (!groups.length) throw Error('未找到 Windows 应用图标资源')
  for (const group of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons)
  }
  for (const info of Resource.VersionInfo.fromEntries(res.entries)) {
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, {
        FileDescription: productFilename, ProductName: productFilename,
        OriginalFilename: filename, ProductVersion: version, FileVersion: version
      })
    }
    info.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  fs.writeFileSync(file, Buffer.from(exe.generate()))
}
