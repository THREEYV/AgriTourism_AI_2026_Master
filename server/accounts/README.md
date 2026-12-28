# 乡韵智创云账号服务

当前为预留功能。将 electron/features.json 的 cloudAccounts 改为 true 并重新构建后，客户端才会使用下列配置。

由一台服务器运行一个 Node.js 24 进程，使用独立的 SQLite 数据库。桌面端和网页端连接同一个 HTTPS 地址后，可使用相同的云账号。仅同步手机号、账号 ID、昵称及密码变更。作品、收藏、报告及模型配置留在各设备。已有离线账号与云账号相互独立，手机号相同也不会自动合并。

## 准备腾讯云短信

1. 在腾讯云短信控制台创建应用，完成短信签名和注册、重置密码两个验证码模板的审批。两个模板都只使用一个参数作为六位验证码，有效期固定写为 5 分钟。
2. 为账号服务创建仅允许发送短信的专用凭据，在腾讯云控制台设置费用告警和发送额度。参考[腾讯云 SendSms 接口](https://cloud.tencent.com/document/product/382/55981)。
3. 在仓库根目录执行下列命令。将输出的随机值填到 OTP_SECRET。不要把密钥写到 VITE_ 变量、桌面包、聊天或 Git 中。

```powershell
npm.cmd ci --prefix server/accounts
if (!(Test-Path server/accounts/.env)) { Copy-Item server/accounts/.env.example server/accounts/.env }
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

将 TENCENT_SECRET_ID 和 TENCENT_SECRET_KEY 填为专用凭据，SMS_APP_ID 填短信应用的 SmsSdkAppId，SMS_SIGN 填审核通过的签名内容，SMS_REGISTER_TEMPLATE 和 SMS_RESET_TEMPLATE 填模板 ID。WEB_ORIGINS 只列实际网页来源，英文逗号分隔，不含路径或结尾斜线。只在首次配置时复制示例，保留已有配置。

## 启动和部署

在项目根目录运行 `npm run accounts`。服务只监听 127.0.0.1，浏览器访问 http://127.0.0.1:8790/health 检查进程。健康检查不会发送短信。缺少必要凭据时服务拒绝启动。

生产环境把 server/accounts 和 electron/auth.mjs 按原目录结构部署在同一主机，保留根 package.json，在根目录安装上述服务依赖。使用专用系统账户运行并限制 .env、数据库目录的访问权限。ACCOUNTS_DB 指向可持久化且定期备份的位置。单进程运行，不要启动多个副本。将服务交给进程管理器常驻。在同机反向代理上配置域名和 HTTPS，仅公开代理的 443 端口。例如 Caddy 配置如下，替换示例域名。

```caddy
accounts.example.com {
    reverse_proxy 127.0.0.1:8790 {
        header_up X-Real-IP {remote_host}
    }
}
```

仅当代理会覆盖客户端传入的 X-Real-IP 时设 TRUST_PROXY=1。避免记录请求体和 Authorization。对公网启用网关限流和短信防刷。当前应用单号每分钟最多一次、每 24 小时最多 5 次，单 IP 每小时最多 15 次，服务每 24 小时最多 100 次，按首次请求起算，失败请求也可能计数。验证码 5 分钟有效、最多试错 5 次，注册与找回不能混用。

## 连接客户端

本机联调时在另一个 PowerShell 窗口运行，真实服务会产生短信费用。

```powershell
$env:XY_AUTH_URL='http://127.0.0.1:8790'
$env:VITE_XY_AUTH_URL=$env:XY_AUTH_URL
npm.cmd run desktop
# 网页开发使用 npm.cmd run dev
```

生产环境将地址换为同一个 HTTPS 域名。桌面版在启动进程的环境中设置 XY_AUTH_URL。网页在构建前设置 VITE_XY_AUTH_URL。GitHub Pages 通过仓库 Actions 变量 XY_AUTH_URL 配置后重新部署，Pages 只托管网页。未设置地址的客户端使用离线账号模式。不要在网络故障时切换到同手机号的离线身份。

首次使用请选择注册并接收验证码。忘记密码时退出登录，在登录页选择“忘记密码？”。重置成功后服务端撤销全部会话，其他在线设备在重新聚焦或约一分钟内检查状态。个人中心可修改昵称。登录凭据在网页端使用浏览器存储，在桌面端勾选保持登录时通过系统加密后存储。共享设备请主动退出。

## 验证

在根目录执行 `npm test`。云账号测试仅使用进程内的测试发送器和临时数据库。上线前分别在桌面端和网页端用本人手机号完成注册、登录、修改昵称、重置密码、旧密码拒绝和重新登录验证。
