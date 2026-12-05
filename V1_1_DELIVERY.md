# Ambient V1.1 交付记录

产品原则：Less UI. Less Noise. More Flow.

## 页面与交互

- 原有三个 Tab、深色/紫色品牌、三种窗口形态和单 Tauri 窗口保持。
- 音源页成为“我的音源”：标题、添加按钮、名称搜索、全部/网络电台/本地音乐筛选和“我的收藏”。
- 紧凑行显示类型图标、名称、来源/文件信息、心形收藏、播放和更多操作。当前播放、暂停、加载和错误状态通过轻量文字和颜色表达。
- 网络电台可添加、编辑名称与 Stream URL、收藏和移除。保存与播放分开，支持保存并播放；URL 格式错误立即反馈；播放结果以 playing 事件为准。
- 本地文件可多选导入、编辑显示名称、收藏和移除；不会自动扫描磁盘或建立播放队列。移除确认明确说明不删除原始文件，删除当前音源会停止播放。
- 添加成功、重复文件、部分导入失败、空列表、无搜索结果、空收藏和错误都有实际反馈。
- 正在播放保持原结构，中央始终显示真实时域波形；可视化页独立选择 Waveform/Spectrum，两者读取同一个 AnalyserNode。
- 弹窗有键盘焦点管理、Tab 焦点循环和 Escape 关闭，不会在填写表单时触发收缩或播放快捷键。

## 数据结构与持久化

复用 Source 名称和 kind 字段，通过 TypeScript 联合类型区分：

| 数据 | 字段 |
| --- | --- |
| 公共 | id（UUID）、kind、name、description、isFavorite、createdAt、updatedAt |
| 网络电台 | url |
| 本地文件 | storage（browser/native）、fileName、fileRef 或 filePath、可选 size/lastModified |

Zustand persist 保存一个轻量元数据记录和 lastSourceId。偏好与播放状态仍由现有 Store 管理；应用启动恢复引用，状态保持 idle，不自动播放。旧版记忆的自定义电台迁移一次。

浏览器本地音频存入单个 IndexedDB files object store，不将文件字节或临时 Blob URL 放入 localStorage。导入时没有播放器或 Blob URL；播放时才解析文件引用。重复文件按原文件名、大小和修改时间识别；若对应存储已丢失，重新导入修复旧引用并保留收藏。

桌面记录用户选择的路径，通过系统多选对话框获取访问范围。新增必要的官方 Rust persisted-scope 插件，重启时恢复这些已选文件的访问范围，不配置整个磁盘的通配权限。播放时按需 readFile；移除库记录不调用文件删除 API。

## AudioService

- select 统一接收音源 ID 或音源对象，两类来源走同一控制层。
- 唯一 HTMLAudioElement、唯一 AudioContext 和唯一 AnalyserNode；页面和窗口切换不重建它们。
- 本地文件由可恢复引用解析为临时 URL。停止/切换/删除/退出释放当前 URL；过时的异步解析结果也立即释放。源文件和库内文件引用可以再次解析。
- 只改当前音源名称保持播放；修改电台 URL 停止旧流并等待用户播放；删除当前源取消待完成操作、停止音频和清理资源。
- playing 事件代表成功；MediaError/播放拒绝/超时区分连接、无效音频、权限和文件不可用。CORS 探测仅决定分析能力，不判定可播放。
- 跨域重定向导致匿名播放失败时尝试一次直接播放；分析分支保持与可听输出分离，分析失败不静音。
- captureStream 分支负责分析，不接 destination，避免双重音频输出。播放结束释放采集轨道，重新播放时重建采集分支并复用上下文与分析器。
- 开发热更新释放旧引擎，防止重复实例和事件监听。

## 可视化与性能

保留真实采样缓存，暂停后按时间衰减到静止，约 600–700 ms 内停止持续调度（与输入能量相关）。Waveform 读取时域；Spectrum 读取频域并按对数分组。每帧只读取所选模式的数据。

默认约 30 FPS，收缩约 15 FPS；document.hidden 或 IntersectionObserver 检测到不可见时取消 RAF。恢复可见时重启，组件卸载清理 RAF、观察器与事件监听。减少动态效果使用静态反馈，不伪造音频数据。

生产 JS 约 292.11 kB / gzip 90.44 kB，CSS 17.57 kB / gzip 4.55 kB；相比原版本 JS gzip 约增加 4.9 kB，CSS gzip 约增加 1.1 kB。无新增前端运行时框架或依赖。新增 fake-indexeddb 和 Node 类型仅用于开发测试。

文件在播放时才被读取，但原生 readFile 仍会将整文件读入内存，大文件可能出现瞬时内存峰值。浏览器存储受配额和回收机制影响，失败会反馈；跨浏览器、跨电脑的文件引用无法共享。

## 验证

- npm run build：TypeScript 和 Vite 生产构建通过。
- npm test：4 个测试文件，27 项通过。
- 音频测试 14 项：实例复用、异步切换竞态、CORS 降级、超时、音量静音、采集重建、URL 释放、HTTP 可读但无有效音频、网络媒体错误、取消后的异步 URL 回收和上下文复用等。
- 音源库测试 6 项：持久化和重新水合、组合筛选、无效编辑回滚、播放中改名与改 URL 差异、当前源删除、旧版迁移。
- 文件存储测试 4 项：批量导入、按需 URL、重复处理、移除后文件不可用、部分无效文件、缺失引用修复及原始 native 文件不被删除。
- Canvas 测试 3 项：暂停保留实际采样并停止调度、页面隐藏/不相交时取消并恢复、模式仅读取对应数据。
- 实际浏览器：添加测试电台、格式错误反馈、编辑、收藏、搜索+收藏组合筛选、重新加载持久化、真实 WAV 音频 URL 播放和删除确认成功。
- 实际浏览器批量选择：文件选择自动化连接超时，最终 UI 结果未确认；不视为通过。相关数据、资源和解析逻辑已由测试覆盖。

## 尚需验证与范围边界

- Tauri 原生编译和已选文件权限恢复尚未实测：当前缺少 Rust/Cargo/MSVC，不能用 Web Preview 代替桌面验收。
- WebView2 captureStream、全格式兼容、DPI/多显示器、2 小时连续播放与安装包仍需 Windows 实测。
- 当前按媒体错误分类，浏览器在部分网络/格式失败时只给通用错误，无法保证获得服务器的详细原因。
- 无播放队列、歌单、歌词、标签编辑、扫描磁盘、云账号、AI 推荐、自动发现或新增一级导航，均按本轮范围排除。

## 修改文件清单

| 文件 | 改动 |
| --- | --- |
| src/types.ts | 联合音源模型和错误类型 |
| src/store.ts | 统一播放状态，新增错误分类，分离源库持久化 |
| src/sources.ts | 预置电台元数据和格式提示 |
| src/library.ts（新增） | 音源增删改、收藏、筛选、持久化和迁移 |
| src/localFiles.ts（新增） | 批量导入、文件存储、按需解析、移除 |
| src/libraryActions.ts（新增） | 编辑/删除与当前播放的协调 |
| src/SourceLibrary.tsx（新增） | 列表、筛选、弹窗、确认、反馈 |
| src/library.css（新增） | 紧凑列表、弹窗和中央播放区域样式 |
| src/audio.ts | 统一引用解析、错误分类、资源生命周期和 HMR 清理 |
| src/Visualizer.tsx | 真实采样缓存、暂停衰减、可见性和绘制节流 |
| src/App.tsx | 接入新音源库，保持现有导航与窗口，中央波形和取消加载 |
| src/main.tsx | 旧数据迁移、恢复上次引用、样式入口 |
| src/vite-env.d.ts（新增） | Vite HMR 类型 |
| src/audio.test.ts | 音频回归和新增生命周期验证 |
| src/library.test.ts（新增） | 源库持久化和编辑删除验证 |
| src/localFiles.test.ts（新增） | 可恢复多文件存储验证 |
| src/Visualizer.test.tsx（新增） | 真实采样衰减和可见性验证 |
| vite.config.ts | 纳入 TSX 测试 |
| package.json / package-lock.json | 1.1.0，新增仅测试用依赖 |
| src-tauri/Cargo.toml / src-tauri/src/main.rs | 官方文件访问范围持久化插件，版本同步 |
| src-tauri/tauri.conf.json | 版本同步，保留单窗口与现有权限 |
| test-fixtures/ambient-second.wav（新增） | 第二个本地批量选择测试样本 |
| README.md / IMPLEMENTATION_PLAN.md / V1_1_DELIVERY.md | 运行说明、进度和交付记录 |
