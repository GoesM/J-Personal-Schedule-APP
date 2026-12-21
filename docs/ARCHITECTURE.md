# 开发指引

1.3.0 新增长期 TODO 独立协议与页面；详细文件格式、因果索引、断电顺序及懒加载策略见 [长期TODO存储设计](LONG_TODO_STORAGE.md)。`src/long-store.mjs` 负责可注入 IO 的存储，`src/long-view.mjs` 负责分组、排序与完成折叠。七日导航与日程网格共用 `.daily-pane` 滚动容器、轴宽和列宽；手机有两个页面，桌面并列显示。十五日视图已移除。

## 模块职责

| 路径                              | 职责                                                          |
| --------------------------------- | ------------------------------------------------------------- |
| src/model.mjs                     | 本地日期、四色状态、不可变操作物化、时间轴边界、重叠日程分栏  |
| src/store.mjs                     | Native 文件桥、本地操作记录读写与 JSON 导入           |
| src/sync.mjs                      | 设备配对、同步锁、增量上传、分页下载与游标推进            |
| src/app.mjs                       | 日期导航、日程渲染、编辑表单、冲突处理、设置及帮助           |
| src/style.css                     | 两段式日期表与响应式样式                                      |
| desktop/main.cjs                  | Electron生命周期、受限文件IO、HTTPS代理、系统加密、文件导出   |
| desktop/preload.cjs               | 唯一受限Native IPC入口；renderer无Node权限                    |
| android/src/.../MainActivity.java | Android WebView宿主、Keystore、文件IO/HTTPS桥接、系统文件选择 |
| scripts/build.cjs                 | 共用前端bundle                                                |
| scripts/android.cjs               | Android资源/Java/dex/zip对齐/签名流程                         |
| src/update-check.mjs              | 比较发行标签与安装版本，缓存提醒、忽略及延后状态 |
| src/update-sync-queue.mjs         | 合并离线改动，空闲时执行同步并退避重试 |
| server/app.py / server/manage.py  | HTTPS 入口之后的 WSGI 接口、SQLite 操作日志与设备管理 |
| tests/*.test.mjs / server/test_api.py | 客户端与服务端回归测试 |

修改业务规则先修改model并加测试，再改界面。新增Native方法要同时实现Windows/Android分支，严禁返回凭据或允许任意文件路径。界面通过textContent输出用户文本，不拼接用户HTML。WebView只允许本地页面导航，日程请求限定到配对的 HTTPS 服务地址。检查软件更新经独立原生接口访问公开的 GitHub Release，设备令牌仅用于私人同步服务。

## 本地操作与视图

1.2.0：`model.color(item,now)` 使用本地实时时钟，完成状态优先于日期/重要性/旧课程类型；未完成日程按结束时间、无时间TODO按日期判断过期。`planner-view.mjs` 的日程/待办卡片分别由独立勾选按钮与正文编辑按钮组成，禁止嵌套按钮；按日期提供“＋日程”独立行，不覆盖时间格内的晚间安排。

`src/exit.mjs` 负责已配对设备的退出检查。它等待表单保存与同步结束，再检查本地待上传更改。用户可在退出前同步，网络失败时可重试或保留本地记录后退出。

Windows `close` → preload退出事件 → 共享退出控制器 → Native `exit` 授权关闭；Android返回键/工具退出 → 同一控制器 → Activity.finish。`--exit-smoke-test` 仅使用临时目录、隐藏窗口、占位凭据和自动拒绝同步，在真实窗口关闭事件上验证提示与直接退出，绝不打开正式用户数据。系统强制结束进程/后台任务无法保证执行退出钩子，不做后台强制上传。

Android系统栏处理参考：[Android官方边到边布局指南](https://developer.android.com/develop/ui/views/layout/edge-to-edge)。原生容器将systemBars/displayCutout与IME边距分离处理，网页只使用已经避让的可用高度。

1.1.0 界面分层：`src/planner-view.mjs` 负责纯 DOM 视图（十五日日期条、七日/十五日时间表、手机单日卡片、TODO 与统计），`src/app.mjs` 负责选中日期、视图模式及操作回调。760px 以下自动使用单日，手动选择视图时尊重选择。时间表按可用高度分配自适应分段，并确保短日程的共同时间段足够可读，避免卡片重叠。手机的原生 `FrameLayout` 处理系统栏/刘海/键盘 insets，网页不再自行猜测状态栏高度。

界面开发验收：先 `npm run build`，启动 `node scripts/preview.cjs`，再运行 `node_modules/electron/dist/electron.exe scripts/ui-smoke.cjs`。预览仅在127.0.0.1监听，临时示例操作保存在内存，不连接私人服务或用户目录。离屏 Chromium 检查1320/390/360px宽度、页面溢出、日程卡片、手机弹窗与菜单，截图保存在 `env/ui-1.1.0/`。`tests/ui.test.mjs` 同时检查双端自动布局、视图切换、翻页、TODO快速完成和原有CRUD。

`src/item-form.mjs` 校验有起止时间的日程和只有日期的当日 TODO，`tests/ui.test.mjs` 通过实际表单入口验证保存及显示。

每次编辑创建`repo/ops/<uuid>.json`，结构：`{id,itemId,parents,at,item,deleted}`。item包含title/date/start/end/location/notes/kind/done/important。删除是tombstone，不物理删除日志。parents是本次编辑所基于的所有活跃版本ID。

物化时按itemId分组，被其他操作parents引用的版本不是head。剩一个head是确定版本；多个head是并发冲突。列表选一个确定顺序的临时展示版本，但冲突界面保存所有heads；采用版本时创建新操作，以所有heads为parents。时间戳仅用于展示排序，不作为静默覆盖依据。

## 配对与增量同步

设置页接收 HTTPS 服务地址和本设备授权码。码的格式为 `js1.<证书 SHA-256 指纹或 ca>.<令牌>`。指纹为 64 位小写十六进制，`ca` 表示使用系统信任的证书；令牌为 43 位 URL 安全字符。客户端将设备凭据保存在原生宿主；服务端为每台设备单独保存令牌摘要。详见[服务端指南](../server/README.md)。

首次连接先验证管理员提供的目标服务，再决定是否合并原配置的数据。`/repo/ops/`、`/repo/longtodo/`、`/repo/preferences/` 延续本地布局；上传对象分别为 `daily`、`long` 和 `appearance` 的不可变操作。MBTI 形象使用其自身的逻辑版本规则。

- `GET /v1/status` 返回服务实例 UUID 与日志最新序号。
- `POST /v1/sync` 接收实例、当前游标和待上传操作，也可用空列表只取变化。服务端在事务内按类型及操作 ID 去重，同一 ID 遇到不同内容时回滚整批。
- 响应从请求游标之后按序返回变化。每页最多 128 条并有 3 MiB 限制，`more` 表示仍有下一页。客户端保存已应用的游标后继续读取，失败可重试。
- 可见行程采用客户端的因果版本计算。服务端接收顺序用于分页，不能据此舍弃离线并发编辑。
- 服务实例或游标不匹配时停止推进，保留本机记录。日程变化检查与 GitHub 软件更新检查各自维护状态。

同一实例使用 SQLite WAL。服务端管理命令提供初始化、签发、吊销和在线备份。部署参数和私密配对信息保存在运行环境中。

## 发布检查

1. 运行 `npm test` 和 `python3 -m unittest discover -s server -v`，覆盖客户端行为与服务端协议。
2. npm run package:android：apksigner验证。
3. npm run package:win：免安装目录与ZIP。
4. `J人日程APP.exe --smoke-test`：独立临时数据、隐藏窗口启动、输出SMOKE_REPORT并退出。
5. 同步集成验收：使用独立测试服务、两个测试设备码和虚构记录，验证离线编辑、并发修改、冲突处理及设备吊销。
6. 真机验收：安卓安装、离线新增、退出重开、备份恢复。真机验收结果应按本次发布实际情况记录。

所有依赖许可证随Windows运行时打包。APK 附带客户端第三方许可。安卓签名私钥须安全备份并持续沿用。Windows暂未购置签名证书，不提供“已签名可信发布者”保证。
