# 织语 · 开发交接

[产品与启动](README.md)　·　[操作手册](docs/使用手册.md)　·　[复现任务](docs/复现与试用.md)　·　[项目事实](PROJECT_FACTS.md)

**先跑通一条路径。** 按首页启动本机服务，把[书展四句话](examples/book-fair.txt)按原文摘录生成画布。打开转写，能找回「总容量」和「读者席位」各自的依据，再试校对、撤销和存档。换[另一段发言](examples/cycling.txt)检查有没有混入上场的内容。

## 从哪里读代码

| 要改的环节 | 入口 | 优先核对 |
| --- | --- | --- |
| 创建、输入和模型选择 | [首页](src/Home.jsx) · [启动逻辑](src/launch.js) · [模型选项](src/ai.js) | 无密钥时能走文字摘录。明确每项服务发送什么 |
| 转写与观点整理 | [本机服务](server/backend.js) · [本机模型](server/local.js) · [模型请求](server/providers.js) | 保留原句，分开处理未定稿与定稿，观察失败时画面 |
| 画布、舞台和校对 | [应用](src/App.jsx) · [无限画布](src/InfiniteStage.jsx) · [校对](src/Corrections.jsx) | 讲者与观众窗口分别看。改一处数字后检查旧画面和引用 |
| 纪要与凭据 | [纪要](server/minutes.js) · [设置](src/AiPanel.jsx) · [本机凭据](server/credentials.js) · [Mac 配置](server/desktopKeys.js) | 能撤换凭据，能从结论回到有依据的段落 |
| 运行与交付 | [任务](package.json) · [开发服务](vite.config.js) · [桌面入口](desktop/main.js) · [离线构建](scripts/standalone.mjs) | 单页、开发服务和已安装版本分开测 |

首页横幅复用[声纹山峦](src/ridges.js)和[织结与题字](src/signaturePaths.js)的绘制数据。夜市和河岸画布取自仓库内已有的演示图。

## 新版功能入口

- [资料整理](src/MaterialInbox.jsx)、[本场授权](src/PresentationGrant.jsx)和[发送范围](src/LaunchReview.jsx)共同决定提词、专名与原图的使用边界。
- [实时整理恢复](src/liveRecovery.js)和[试用版摘录](src/trialDraft.js)负责超时后的队列和本机预览。校对时核对[来源追溯](src/legacyPublication.js)及[改口处理](src/engine/spokenEdits.js)。
- [自动配图](src/artProvider.js)和[配图上限](src/imageLimits.js)独立于实时观点上限。测试先选仅本地配图，联网前确认授权与费用。

## 当前边界

- 公开代码以检出的提交为准。先记录 `git rev-parse HEAD` 和 `git status --short`。已发布的单页和桌面包有独立构建时间。桌面、开发服务和 Railway 的凭据来源各自独立。
- [进度记录](PROGRESS.md)保留首次失败、测试范围和待核项。[历史演示](REFERENCE.md)中标为本机的材料不能用作外部可复现证据。未配置真实服务时，单独报告模拟测试和人工演练。
- 下一次交付先用干净检出复测，再用获准的独立密钥、陌生材料、真实双屏和目标平台分别核验。两位外部试用者的实际反馈与改后复测单独留证。

## 改动之前和提交之前

按 [AGENTS.md](AGENTS.md) 和 [CLAUDE.md](CLAUDE.md) 共用的依据核实[愿景](PROJECT_VISION.md)与[计划](MASTER_PLAN.md)。请保留真实提交历史，写清输入、发现的问题、采用的办法及未覆盖场景。不要把具体样例的答案写入产品路径。

只暂存核验过的文件，检查 `git diff --cached --stat`、`git diff --cached` 和 `npm run check:staged`。该命令需手动执行。图片像素、视频内容、历史版本和发布附件要另查。密钥、真实录音、名单、个人日志、安装包和缓存留在本机。
