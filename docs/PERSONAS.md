# 个性化图标

打开“个性化图标”，选择人物后点击“保存”。默认形象为 ISTJ。点击“与云端同步”后，使用相同仓库和分支的其他设备会在同步时应用这项选择。

| 组别 | 可选形象 |
| --- | --- |
| 分析家 | INTJ 建筑师、INTP 逻辑学家、ENTJ 指挥官、ENTP 辩论家 |
| 外交家 | INFJ 提倡者、INFP 调停者、ENFJ 主人公、ENFP 竞选者 |
| 守护者 | ISTJ 物流师、ISFJ 守卫者、ESTJ 总经理、ESFJ 执政官 |
| 探险家 | ISTP 鉴赏家、ISFP 探险家、ESTP 企业家、ESFP 表演者 |

Windows 会更新应用内图标、窗口图标和本安装的快捷方式。桌面入口为“J人-日程APP”，EXE 文件内置图标为 ISTJ。需要修复入口时，可展开“图标应用与同步”。Windows 和 Linux 桌宠会跟随选择切换。

Android 会先启用所选图标的启动入口，再禁用其他入口。桌面刷新可能有延迟。升级时请使用相同签名的 APK 覆盖安装。

## 维护

- `src/persona-catalog.json` 统一定义类型与名称。选择器、同步、客户端、预览和打包脚本都读这份清单。
- `assets/personas/` 随仓库保存各平台图标。若要从同级的“J人形象设计”刷新资源，在本项目运行 `npx --no-install electron scripts/import-personas.cjs`。J 型使用已有日程图标，P 型使用 16 型人物库搭配同一套日历标识。
- `src/appearance-store.mjs` 以追加记录保存选择。P 型记录在 `mbti` 字段，`persona` 为旧客户端保留上一次可用的 J 型或默认 ISTJ。新版优先读取 `mbti`。
- `desktop/personas.cjs` 管理本机缓存、窗口图标和快捷方式。Android 端使用 `scripts/persona-resources.cjs` 生成资源并校验 Manifest 中固定的 16 个启动别名，升级时需保留原别名。

人物图像归属 16Personalities / NERIS Analytics Limited；资源来源和使用说明随程序一同打包。此更新为本地自用交付，不包含对第三方素材的再授权。
