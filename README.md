<div align="center">

# J人日程APP

<sub>J PERSONAL SCHEDULE</sub>

**日程有条理，数据有归属。**

**电脑上从容安排，手机上随时查看。让日程跟着你走，而不是留在某一台设备里。**

日程、单日 TODO 与长期 TODO 可离线编辑。将设备配对到同一个私人日程服务，电脑和手机即可同步。

`Windows` · `Ubuntu / Linux` · `Android` · `离线优先`

**[下载客户端 →](https://github.com/GoesM/J-Personal-Schedule-APP/releases/latest)** &nbsp; · &nbsp; [使用教程](docs/USAGE.md) &nbsp; · &nbsp; [开发指南](docs/DEVELOPMENT.md)

</div>

## v2.0.1 · Android 单日安排与快捷清单

[Android v2.0.1](https://github.com/GoesM/J-Personal-Schedule-APP/releases/download/v2.0.1/J-Personal-Schedule-2.0.1-Android.apk) · [Windows v2.0.0](https://github.com/GoesM/J-Personal-Schedule-APP/releases/download/v2.0.0/J-Personal-Schedule-2.0.0-win.zip) · [Linux v2.0.0](https://github.com/GoesM/J-Personal-Schedule-APP/releases/download/v2.0.0/J-Personal-Schedule-2.0.0-linux-x64.tar.gz)

Android 的每日安排与长期 TODO 可从底部切换。日程和当日 TODO 在同一页连续滚动，卡片会随文字和子项展开。点开常驻通知即可查看彩色清单、切换分组和勾选事项。[本次更新说明](https://github.com/GoesM/J-Personal-Schedule-APP/releases/tag/v2.0.1)

## v2.0.0 · 私人云同步

打开「云端同步设置」，粘贴管理员提供的 HTTPS 服务地址和本设备的授权码，再点「连接并同步」。首次配对时可选择合并本机已有日程。未配对的设备可继续离线使用。[使用教程](docs/USAGE.md) · [部署自己的服务](server/README.md)

客户端会检查 GitHub 上发布的新版本。看到提示后可打开下载页，也可选择明天提醒或忽略此版。

### v1.1.5 · 全部 16 种 MBTI 形象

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
| Windows 解压运行，Android 安装 APK，Linux 解压运行 | 每台设备用独立授权码连接同一服务，可单独撤销丢失设备的权限 |
| 日程、单日待办和可选截止日期的长期清单 | 离线更改先存本机，恢复联网时自动尝试同步 |
| 浅黄普通、浅红重要、浅绿完成、浅灰过期未完成 | 同一事项出现并发编辑时，在「版本冲突」中处理 |
| 快捷勾选、搜索、重复安排、导入导出备份 | MBTI 形象随日程一起同步 |

急需在另一端查看时，可在编辑端和查看端依次点击 **「与云端同步」**。

## 隐私由你掌控

私人服务通过 HTTPS 收发日程，并将记录保存在服务器的 SQLite 数据库中。获准管理数据库和备份的人可以读取这些记录。公开源码及 GitHub Release 仅用于分发软件。设备授权码由管理员签发，请通过私密渠道交付。

## 从这里开始

- **我要使用** → [下载、安装、设备配对与操作指南](docs/USAGE.md)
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
