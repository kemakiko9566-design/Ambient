# Ambient

Edge Docking（Core）：拖到屏幕顶部附近自动吸附，继续向上推则收入边缘，只留下约 5px 触发区；悬停滑出，移开延迟收回，向下拖动恢复自由悬浮。无需模式按钮。停靠与展开/收缩独立，隐藏时暂停 Canvas 工作而保持音乐播放。实现与验收记录见 [Edge Docking](docs/EDGE_DOCKING.md)。

Windows 桌面灵动岛音乐播放器，基于 Tauri 2、React、TypeScript 和 Canvas。

## 在线预览（GitHub Pages）

Web Preview 线上入口：

[打开 Ambient](https://kemakiko9566-design.github.io/Ambient/)

仓库已公开，GitHub Pages 使用 GitHub Actions 自动构建与发布。部署状态可在[Actions](https://github.com/kemakiko9566-design/Ambient/actions/workflows/pages.yml)查看。

推送到 main 或手动运行 Deploy Web Preview to GitHub Pages 即可更新网站。线上构建通过 AMBIENT_WEB_BASE=/Ambient/ 适配子路径；本地和 Tauri 构建默认使用相对资源路径。

在线预览支持音源管理、网络电台、本地文件导入和真实可视化。窗口拖动、置顶和系统文件路径恢复仅在 Tauri 桌面版生效。本地文件只保存在使用者的浏览器中，不上传到网站服务器。

## 开发

液滴停靠预览：默认居中的小胶囊可以自由拖动；靠近顶部磁吸，继续向边缘内拖入后收窄为水滴、融入顶部，再露出细横线。点击或下拉横线恢复。停靠与展开相互独立，网页与桌面使用同一套轮廓和弹簧状态。实现与测试说明见 [EDGE_DOCKING.md](./docs/EDGE_DOCKING.md)。

```powershell
npm install --cache .npm-cache
npm run dev
```

打开 http://127.0.0.1:1420 查看浏览器预览。首次启动不自动播放；选择电台或本地音频开始播放。迷你与收缩合并为一个胶囊状态：单击胶囊展开，再单击展开后的顶部主体收起。播放、设置、导航和音源操作互不触发形态切换。键盘聚焦主体后按 Enter 或空格同样可切换。点击岛外、Esc 或右上角收起按钮也恢复胶囊。胶囊主体、波形和展开面板的文字或空白区域都可拖动原生窗口，按钮、音源条目和音量滑块保留各自操作；拖动结束不会误触展开或收起。桌面版播放器本体采用不透明深色背景，圆角外侧保持透明。保留柔和的尺寸过渡，减少动态效果时停用动画。

```powershell
npm test
npm run build
npm run tauri dev
npm run tauri build
```

原生运行与 NSIS 打包需要 Rust MSVC 工具链、Visual Studio C++ Build Tools 和 WebView2。当前本机已有 WebView2，但缺少 Rust/Cargo 与 MSVC，不能直接在本机编译。

仓库提供 [Windows 桌面构建工作流](https://github.com/kemakiko9566-design/Ambient/actions/workflows/windows.yml)，应用代码推送到 main 后自动在 GitHub 的 Windows 环境构建，也可手动触发。成功后在运行页面的 Artifacts 下载 `Ambient-Windows-x64`（可执行文件）或 `Ambient-Windows-x64-Installer`（NSIS 安装包）。应用为 Windows x64，使用 WebView2；安装包会处理 WebView2 运行时安装。构建产物暂未签名，原生播放、窗口和文件访问行为仍需在 Windows 上实测。

2026-12-08：[首次 Windows 构建成功](https://github.com/kemakiko9566-design/Ambient/actions/runs/48046976859)，对应应用代码提交 `4f099ac`，40 项测试通过。可执行文件与安装包已下载到本机 `desktop/` 文件夹，下载压缩包的 SHA-256 与 GitHub 构建记录一致。本机已启动应用并观察到胶囊、展开与收起状态；后续 UI 自动化遇到窗口尺寸与控件树不同步，音频播放和文件导入尚未完成原生实测。安装包尚未在本机安装。

桌面窗口移除外层的 12px 留白和外阴影，原生窗口尺寸与可见播放器一致。1.1.4 使用透明 WebView 中的 CSS 圆角绘制边缘，避免 Windows 硬裁剪带来的锯齿。浏览器预览使用尺寸过渡，桌面版由原生窗口直接调整尺寸。

## 架构

- `src/audio.ts`：应用级唯一 HTMLAudioElement 和 AudioContext。播放器直接出声，`captureStream()` → MediaStreamAudioSourceNode → AnalyserNode 只负责分析，避免分析失败影响播放。目标 WebView2 的 captureStream 支持需要实测；不支持时明确显示分析不可用。
- `src/window.ts`：单窗口尺寸、工作区定位、拖动和置顶；窗口调用按顺序执行。
- `src/store.ts`：唯一播放状态和偏好；`src/library.ts`：轻量音源元数据、收藏、增删改、上次播放引用和旧数据迁移。不自动播放。
- `src/localFiles.ts`：浏览器单个 IndexedDB 文件存储；桌面持久化所选路径，播放时按需读取并生成临时 URL。桌面通过 persisted-scope 插件恢复所选文件访问范围。
- `src/SourceLibrary.tsx` 与 `src/libraryActions.ts`：紧凑列表、搜索、类型和收藏筛选、添加/编辑弹窗、删除确认及当前播放清理。多文件导入不自动播放。
- `src/Visualizer.tsx`：真实时域波形 / 对数分组频谱，暂停保留真实采样并平滑衰减；默认 30 FPS，收缩 15 FPS，隐藏或不可见时停止调度，静止后停止循环。
- `src/App.tsx`：胶囊与展开两种形态、音源、错误、设置、键盘和浏览器预览。

“发现电台”通过 Radio Browser 的公开 API 联网获取电台，支持名称搜索、风格筛选、分页和刷新；没有内置电台列表。默认随机获取，名称搜索按热度排序。目录请求超时后尝试备用服务，失败时显示重试入口。仅展示目录检查正常的 HTTPS 非 HLS 音源，实际播放兼容性及 CORS 仍取决于来源、网络和 WebView2；目录检查不等于本机播放验收。暂不支持 HLS、曲目元数据、播放列表、托盘或全局快捷键。

发现页的电台在播放或收藏后保存到“我的音源”，手动添加和本地导入也保存在这里。旧版本未编辑、未收藏的预置电台自动移除，已编辑或收藏的保留。目录请求只发送搜索条件，不上传个人音源或本地文件。

完整计划和原生验收项见 `IMPLEMENTATION_PLAN.md`，产品基线见 `Ambient_Product_Docs_V1.0/`。

## V1.1 音源管理

“我的音源”是轻量个人收藏夹。网络电台支持名称和 URL 编辑；本地音频支持批量导入、名称编辑和移除。两种音源共用收藏、搜索、类型筛选和播放控制。移除只清理库记录与浏览器保存的副本，不删除用户原始文件。

浏览器文件存储绑定当前站点和浏览器；清除站点数据或浏览器回收存储后需重新导入。原生路径绑定本机；文件移动、丢失或权限变化时需重新选择。实际解码能力取决于浏览器/WebView2，保存电台并不代表已验证可播放，只有实际 playing 事件代表播放成功。

本轮交付、修改文件与验证限制见 `V1_1_DELIVERY.md`。

界面已融入 Elsewhere 的毛玻璃胶囊与柔和双光球视觉。双光球由播放器真实音频能量驱动，复用现有 Canvas 和分析器；保留深色主题，不请求麦克风。迁移与验证说明见 `VISUAL_MIGRATION.md`。
