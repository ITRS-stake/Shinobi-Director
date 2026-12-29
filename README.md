# Shinobi Director · 忍界导播台

在 Windows 上预览、切换并播出《火影忍者》手游赛事画面。导播台读取 [Shinobi Match Control](https://github.com/ITRS-stake/Shinobi-Match-Control) 的公开赛事，也可以脱离平台离线演练。

[下载 v0.3.3 Windows x64 便携版](https://github.com/ITRS-stake/Shinobi-Director/releases/tag/v0.3.3) · [安装与使用](使用说明.md) · [非商业使用许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)

![演练状态下的预览和播出](docs/studio.png)

## 第一次播出

1. 在 Release 页面下载 `Shinobi-Director-v0.3.3-win-x64.zip`。用 PowerShell 运行 `Get-FileHash .\Shinobi-Director-v0.3.3-win-x64.zip` 并与 `SHA256SUMS.txt` 比对。完整解压后启动 **忍界导播台.exe**。便携版含运行时，无需另装 Node.js。
2. 控制台地址为 http://127.0.0.1:13230/ 。OBS 新增浏览器源，填写 `http://127.0.0.1:13230/out`，尺寸 **1920 × 1080**，放在游戏画面上方。
3. 选择「模拟演练」，在左侧预览并按空格播出。可使用置顶小窗切换场景、推送播出。右侧是观众看到的图层。演练结束先清屏。
4. 本机平台默认端口 13222。如用公网平台，在程序目录创建 `cloud.txt`，仅填写自己的 HTTPS 根地址。托盘退出后重启，选择「公网服务器」。只读公开比赛，无需提供任何账号或密码。

## 画面

支持全局与分区赛程、季军赛、公 BAN、私 BAN、比分和双方忍者、通灵、秘卷。可在全屏阵容、透明画框和底栏之间切换。游戏画面由 OBS 下方图层提供。

![双方阵容](docs/pick.png)
![画框布局与游戏画面位置](docs/obs-layout.png)

## 开发和打包

使用 Windows x64、PowerShell 7 和 Node.js 24。在项目根目录运行 `node --use-system-ca server.mjs` 可直接使用网页版。桌面托盘和置顶小窗需要 Windows 启动器。

1. 从 [Node.js 24.14.0 发布目录](https://nodejs.org/dist/v24.14.0/) 下载 `node-v24.14.0-win-x64.zip` 并核对官方校验值。将其中的 `node.exe` 和 `LICENSE` 分别放为 `runtime/node.exe` 和 `runtime/LICENSE.txt`。运行时仅包含在便携包中。
2. 运行 `./build.ps1`，用 Windows 自带 .NET Framework 4.x 编译器生成启动器。
3. 如要使用自动化浏览器测试，运行 `npm install --no-save --package-lock=false playwright` 和 `npx playwright install chromium`。在空闲测试端口执行以下命令。默认使用模拟数据，测试截图仅存入 tests 目录。

```powershell
$env:DIRECTOR_TEST_PORT='13347'
node --test tests/*.test.mjs
node tests/interrupt.mjs
node tests/launcher.mjs
node tests/studio.mjs
node tests/panel.mjs
```

4. 运行 `./package.ps1`，脚本将便携包写入上级目录的 releases 文件夹并逐项验证。请使用空的输出位置，已有同名包会阻止覆盖。

`feed.mjs` 解析平台公开赛事，`server.mjs` 管理预览和播出，`web/` 负责页面与图层。内置图鉴无需生成。仅在需要更新映射时，将赛事平台源码放到同级的 Shinobi-Match-Control 目录，运行 `node catalog.mjs`，并同步素材及清单。

## 使用范围

源码公开，个人与社团非商用免费。商业赞助、收费或盈利直播等商用须事先获得书面授权。定制非商用许可不属于 OSI 开源许可。第三方素材和运行时按各自授权处理。
