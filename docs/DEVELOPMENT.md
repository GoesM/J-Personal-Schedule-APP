# 开发与贡献

[返回首页](../README.md) · [使用教程](USAGE.md) · [架构与数据协议](ARCHITECTURE.md) · [更新记录](CHANGELOG.md)

## 技术路线

共享界面使用原生 JavaScript / HTML / CSS，由 esbuild 打包。Windows 使用 Electron 宿主，Android 使用纯 Java WebView 宿主。两端内置 `isomorphic-git`，通过受限 Native 文件系统和 HTTPS 接口同步不可变操作日志，不依赖运行设备安装系统 Git，也不需要应用后端。

源码仓库与个人日程仓库必须分开。Git 引擎只提交配置的数据仓库，不把本项目源码、构建环境或签名材料推到日程仓库。

## 本地启动

需要 Node.js 24+、npm；Git 用于克隆和贡献源码。构建后的客户端不需要这些工具。

```powershell
git clone https://github.com/GoesM/J-Personal-Schedule-APP.git
cd J-Personal-Schedule-APP
npm ci --cache ./env/npm-cache
npm test
npm run build
npm start
```

`package-lock.json` 固定依赖；首次安装和打包可能需要联网获取 npm / Electron 组件。

## 模块地图

| 模块                                     | 职责                                                      |
| ---------------------------------------- | --------------------------------------------------------- |
| `src/model.mjs`                          | 日期、颜色状态、操作物化、时间轴边界与重叠分栏            |
| `src/planner-view.mjs` / `src/style.css` | 日期条、周表、单日卡片、统计与双端响应式布局              |
| `src/app.mjs` / `src/item-form.mjs`      | 页面交互、表单校验、设置、备份与回收站                    |
| `src/store.mjs`                          | Native 协议、Git 文件系统适配、操作记录读写与导入         |
| `src/sync.mjs` / `src/exit.mjs`          | 提交/拉取/推送、未上传检查与退出状态机                    |
| `src/browser-globals.mjs`                | 为浏览器 Git 库注入 Buffer，不开放 Node 权限              |
| `desktop/`                               | Electron 生命周期、受限 IPC、文件、HTTPS 与系统凭据加密   |
| `android/`                               | Android WebView、Keystore、文件与 HTTPS 桥接              |
| `scripts/`                               | 前端构建、Windows/Android 打包、校验和预览                |
| `tests/`                                 | 模型、表单、退出、双端 DOM 与真实本地 Git smart-HTTP 测试 |

详细接口、操作日志格式、并发冲突和安全边界见 [架构文档](ARCHITECTURE.md)。

## 构建客户端

### 本地 Windows 发行物保留

每次新版本完成打包和验证后，`release/` 仅保留最新一个版本的 `win-unpacked`，以及最新两个版本的 Windows ZIP（每版一份，放在根目录）。按数字版本号排序，先验收再清理，失败构建不替换已有可用版本。清理优先移入回收站；不要终止用户正在运行的旧程序。

同时更新 `release/SHA256.json` 和版本管理表。本规则不涉及个人数据、源码、签名密钥、Android APK 或远端发行记录。后续维护执行细则见项目根目录 `AGENTS.md`。

### Windows

```powershell
npm run package:win
```

输出在 `release/`：免安装目录和 ZIP。若旧程序占用默认输出目录，先构建前端，再指定独立目录：

```powershell
npm run build
npx electron-builder --win dir zip --config.directories.output=release/windows-dev
```

不要终止用户正在使用的程序或清除用户数据来解决输出目录占用。当前没有可信发布者 Windows 代码签名。

### Android

需要 JDK（可使用 Android Studio 的 JBR）和 Android SDK，平台36.1、build-tools36.1.0。当前最低 API26、target35。脚本使用 aapt2、javac、d8、zipalign、apksigner，不依赖 Gradle。

```powershell
$env:ANDROID_HOME = '你的Android SDK目录'
$env:JAVA_HOME = '你的JDK或JBR目录'
npm run package:android
```

务必显式设置路径；脚本原有默认值是作者本机路径。aapt2 资源编译使用临时英文目录，输出仍在 `release/J人日程APP-Android.apk`。

首次构建会在 `env/signing/` 生成自己的签名密钥。安全备份 `release.jks` 和 `password.txt`；同一签名才可持续覆盖升级。**私钥与密码绝不能提交源码或放进 Release**。贡献者自行构建的签名与官方不同，不能直接覆盖官方安装。

## 测试与预览

```powershell
npm test
npm run format
npm run build
node scripts/preview.cjs
```

预览地址为 `http://127.0.0.1:4173`，使用临时示例数据，不连接个人仓库。在另一个终端可运行离屏 Chromium 布局检查：

```powershell
node_modules/electron/dist/electron.exe scripts/ui-smoke.cjs
```

隔离原生烟测（不要省略测试参数）：

```powershell
node_modules/electron/dist/electron.exe . --smoke-test
node_modules/electron/dist/electron.exe . --exit-smoke-test
```

这些测试使用临时数据目录。正常 `npm start` 使用真实本地配置，**开发者不要在测试中填写真实令牌或个人日程**。APK 构建/签名通过不等于 Android 真机验收，发布前应检查安装、系统栏、键盘、备份、退出和跨端同步。

## 欢迎 PR

1. Fork 并新建功能分支，每个 PR 聚焦一个问题。
2. 说明复现步骤、修改原因及验证方式；UI 改动请附桌面/手机的脱敏截图。
3. 修改日期、颜色、冲突或同步规则时补测试；新增 Native 方法须同时实现 Windows 与 Android。
4. 保持数据格式向后兼容；不要静默丢弃冲突、强制推送或清除本地数据。
5. 运行测试与格式化，保留第三方许可证，不提交构建产物、真实数据、令牌或签名材料。

公开仓库目前尚未指定项目开源许可证；第三方依赖按其各自许可证使用。若需要特定授权，请先联系维护者，不要仅因源码公开就假定有某种许可。

## 发布约定

源码进入 Git，ZIP/APK 通过 GitHub Releases 分发；不要把大型安装包加入 Git 历史。版本号需同步 `package.json`、lockfile 和 Android Manifest，Android `versionCode` 递增，签名保持稳定。附当前发行文件的 SHA256 与更新摘要，说明真机验证和已知限制。

上传前检查 `.gitignore`、待提交文件与安装包内容，排除 `env/`、凭据、数据日志、签名私钥和本地验收记录。Windows 完整 ZIP、官方 APK、使用教程和必要的第三方许可一起发布。


## 自适应时间轴（1.6.1）
`src/time-scale.mjs` 将可见日程的占用区间取并集；占用分钟统一为 1.8px，仅连续至少 60 分钟的空闲区间折叠为 32px。所有日期共用同一映射，以保持对齐和日程时长比例。`planner-view.mjs` 提供单段展开与整体切换；整体偏好使用本机 localStorage `compress-idle`，单段展开仅在当前视图内有效。空数据不绘制整天空轴。


## 1.6.2 固定启动器与同步形象
Windows 发行脚本将 release 快捷方式及桌面副本统一指向 launch-current.vbs，通过 UTF-16 current-version.txt 寻找当前 EXE。保持 release 根目录不移动即可跨版本复用。个人快捷方式也优先使用固定启动器。
形象记录位于仓库 preferences/appearance-UUID.json，追加写入、逻辑递增版本；并发同版本按 UUID 确定性收敛，合并后再次选择即覆盖并发结果。Git 同步纳入该目录，退出检查识别未上传偏好。启动拉取后应用云端选择；旧本机偏好仅在成功拉取且云端无偏好时迁移。凭据仍仅在本机。


## 1.6.3 快捷方式图标刷新
原生 appearance 查询会调用 refresh，保存与云端形象应用同样刷新。扫描桌面及本安装 release 的 .lnk，以精确 EXE 路径或 wscript 加精确 launcher 参数识别归属，使用 shell.writeShortcutLink(update) 仅更新 icon/iconIndex。独立 MBTI ico 路径避免覆盖同名图标造成缓存不变。启动补齐后复制的旧图标副本。打包脚本根据本机 appearance.json 更新发行快捷方式；默认不读取其他设置。测试脚本 persona-smoke.cjs 验证真实临时 .lnk 往返，成品冒烟测试禁用用户快捷方式更新。


## 1.7.0 可调时间轴
`resizeRange` 将目标日程覆盖分钟的显示密度按比例缩放；同视图所有日期共享 `timeScale` 的前缀累计映射，因此边界保持横向一致。重叠事项缩小时受最小可用高度约束。1440 个分钟权重存入本机 localStorage `timeline-minute-heights`，非法值回退默认；压缩空闲仍优先为 32px，恢复默认清除此键。日期导航与 overview 均采用 -1..+5。


1.7.1：timeScale 仅接受 items 与 weights；空闲压缩固定开启，移除 expanded/compress 参数和界面开关。idle-gap 为静态 div，无点击行为及展开状态。


1.7.2：所有非占用区间压缩为 6px，idle-gap 无可见文字，仅 title/aria-label 保留时间信息。空闲开始处刻度让位给结束处刻度，避免紧邻重叠。


1.7.3：时间轴标签取实际事件起止时间集合；空闲起点的结束刻度向上偏移 13px，空闲终点的开始刻度保持原位，不再因压缩间隔丢弃结束标签。


## 1.8.0 桌宠

见 [桌宠模块与使用说明](DESKTOP_PET.md)。桌宠及清单不得自行持有 Git 存储实例；修改共用 `save` 成功事件时必须验证新增、完成、失败和导入不误触发。窗口拖动只响应用户输入。素材唯一维护源为相邻 J人形象设计目录。Linux 构建为 `npm run package:linux`。


## v1.0.9
src/children.mjs 负责编辑和整组勾选。children 数组属于父项的同一个 Git 操作，多端同时改同一组时沿用父项版本冲突处理。Android 的 PanelService 管理通知和检查间隔，QuickPanel 提供系统对话框样式的操作界面；通过已有 WebView、数据锁和版本检查执行命令。后台远端版本相同时，只查询一次引用。认证沿用当前仓库设置。

验证：安卓 14 临时模拟器从系统通知打开清单并勾选，回读父项与子项已一起完成。最终 APK 覆盖安装后返回桌面，前台服务仍在。双仓库 Git 测试验证后台检查和子日程传输，Windows 成品通过隔离数据启动检查。
