<div align="center">

# J人日程APP

<sub>J PERSONAL SCHEDULE</sub>

**日程有条理，数据有归属。**

**电脑上从容安排，手机上随时查看。让日程跟着你走，而不是留在某一台设备里。**

日程、单日 TODO 与长期 TODO，一处记录，多端衔接；同步交给你自己的 Git 仓库。

`Windows` · `Ubuntu / Linux` · `Android` · `离线优先` · `无需自建服务器`

**[下载客户端 →](https://github.com/GoesM/J-Personal-Schedule-APP/releases/latest)** &nbsp; · &nbsp; [使用教程](docs/USAGE.md) &nbsp; · &nbsp; [开发指南](docs/DEVELOPMENT.md)

</div>

> [!IMPORTANT]
> **本软件需要一定 Git 使用基础。** 你需要能创建私有仓库、获取 HTTPS 仓库地址，并理解分支和读写访问令牌的配置。
> 客户端内置 Git 引擎，**无需安装 Git，也无需手动敲 Git 命令**；“开箱即用”指解压或安装后即可运行，跨设备同步仍需配置自己的仓库。首次使用请先阅读 [下载与使用教程](docs/USAGE.md)。

## v1.1.5 · 全部 16 种 MBTI 形象

在“个性化图标”里选择形象，保存后点击“与云端同步”，其他设备就能在同步时应用同一选择。桌面端的桌宠也会跟随切换。新版还支持拖动同级子项调整顺序，单日时间轴会随窗口宽度伸缩。[下载 v1.1.5](https://github.com/GoesM/J-Personal-Schedule-APP/releases/tag/v1.1.5) · [图标与同步说明](docs/PERSONAS.md)

### v1.1 · 树形子项与可调侧栏

在日程和当日 TODO 下添加直接子项，在长期 TODO 下逐级展开清单并勾选。桌面端可拖动分隔线调整长期 TODO 的宽度。参与编辑多层子项的设备请一同升级。[下载 v1.1](https://github.com/GoesM/J-Personal-Schedule-APP/releases/tag/v1.1) · [上一版 v1.0.9](https://github.com/GoesM/J-Personal-Schedule-APP/releases/tag/v1.0.9)

## 界面一览

### 1.8.0 · 桌宠与随手清单

八位 J 型角色可常驻 Windows / Ubuntu 桌面：拖动时迈步、松手后原地停留，支持今日与长期 TODO 预览、勾选完成、快捷新增和无声提醒。清单窗口自动避让人物。[桌宠使用说明 →](docs/DESKTOP_PET.md)

[下载 Windows / Linux 1.8.0](https://github.com/GoesM/J-Personal-Schedule-APP/releases/tag/v1.8.0)。同页提供原有 Android 1.7.3 APK；桌宠功能仅用于桌面端。Ubuntu 已在 24.04 WSLg 验证，原生 GNOME 桌面与纯 Wayland 的限制见发布说明。

### 桌面 · 一周安排，尽收眼底

[![Windows 客户端：虚构 Demo 的七日日程与 TODO](release/界面预览/demo/Windows.png)](release/界面预览/demo/Windows.png)

### 手机 · 随时查看，随手记录

<div align="center">
  <a href="release/界面预览/demo/Android.png"><img src="release/界面预览/demo/Android.png" alt="手机 Demo：单日行程与 TODO" width="230" /></a>
  &nbsp;
  <a href="release/界面预览/demo/Android-编辑.png"><img src="release/界面预览/demo/Android-编辑.png" alt="手机 Demo：编辑日程" width="230" /></a>
  &nbsp;
  <a href="release/界面预览/demo/Android-更多.png"><img src="release/界面预览/demo/Android-更多.png" alt="手机 Demo：更多操作" width="230" /></a>
  <p><sub>单日安排 · 快捷编辑 · 更多工具</sub></p>
</div>

<sub>以上均为虚构 Demo，不含个人真实日程。手机图为移动端界面的视口预览；点击可查看原图。[完整预览与说明 →](release/界面预览/demo/README.md)</sub>

## 记录简单，同步自主

在电脑前规划一周，出门后用手机查看下一项安排；临时想到的待办，随手记下，同步后回到电脑继续处理。**无论在书桌前还是在路上，自己的日程都能随身带着走。**

| 日常使用                                                                         | 数据与同步                                                                                       |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **双端开箱即用** · Windows 解压运行，Android 安装 APK，无需 Node 或 Java 环境    | **换设备，不换计划** · 多台 Windows / Android 设备共用同一私有仓库和分支，同步后随时随地查看日程 |
| **三类安排各归其位** · 日程、单日待办、可选DDL的长期清单；桌面双栏，手机独立页面 | **无需自建服务器** · 使用支持 HTTPS Git 的托管服务，无需额外部署应用后端                         |
| **状态一眼可见** · 浅黄普通、浅红重要、浅绿完成、浅灰过期未完成                  | **没有网络，也不打断记录** · 离线查看本机已有日程、记录新安排；联网后同步，启动自动拉取远程改动  |
| **操作顺手** · 快捷勾选、搜索、重复安排、备份与回收站                            | **历史可追溯** · Git 保存变更历史，并保留并发冲突供你选择处理                                    |

点击 **“与云端同步”**：本地保存 → Git commit → pull / 合并 → push。

<sub>多端更新通过 Git 同步，不是实时推送；离线改动需联网后上传，其他设备拉取后才能看到最新内容。</sub>

## 隐私由你掌控

源码仓库是公开的，**你的日程应放在自己创建的私有数据仓库**，不要用本仓库同步个人事项。账户和访问令牌只在各设备本地加密保存，不随日程或备份上传；不需要把凭据交给项目作者。

> [!NOTE]
> Git 提供可追溯的历史与可控的同步，但**不是端到端加密**：仓库中的日程是明文，仓库管理员和托管服务商可能读取。私有仓库不等于加密保险箱。

## 从这里开始

- **我要使用** → [下载、安装、仓库配置与操作指南](docs/USAGE.md)
- **我要开发** → [开发环境、模块结构与贡献指南](docs/DEVELOPMENT.md)
- **我要看版本变化** → [更新记录](docs/CHANGELOG.md) · [历史版本与回归记录](release/版本管理.md)

## 一起改进

欢迎 [提交 Issue](https://github.com/GoesM/J-Personal-Schedule-APP/issues) 和 **PR 贡献**：修复问题、优化体验、补充文档都很有帮助。贡献前请阅读 [开发指南](docs/DEVELOPMENT.md)。

## 支持开发

如果这个小工具帮到了你，欢迎打赏支持。完全自愿，不影响任何功能使用。谢谢！

<div align="center">
  <a href="docs/assets/donate-alipay.jpg"><img src="docs/assets/donate-alipay.jpg" alt="支付宝打赏二维码" width="260" /></a>
  <p><sub>支付宝扫一扫 · 点击图片可查看原图</sub></p>
</div>
