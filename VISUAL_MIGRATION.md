# Elsewhere → Ambient 视觉迁移

参考：https://github.com/kemakiko9566-design/elsewhere 的语音响应背景。

迁移其柔和紫色、交叠球体、毛玻璃胶囊和圆形操作按钮的视觉语言，适配 Ambient 既有深色主题。使用原创 Canvas 2D 实现，不引入参考项目的 p5.js、Shader Park 或麦克风采集代码。

## 改动

- src/elsewhere.css：玻璃面板、胶囊播放控制条、圆形操作按钮、柔和导航选中态、音源列表与添加弹窗的统一视觉；支持不提供 backdrop-filter 的环境退化为实色面板。
- src/soundField.ts：从真实时域 RMS 或频域能量计算响应强度，以两组径向渐变绘制交叠光球。
- src/Visualizer.tsx：可选 ambient 视觉背景，复用既有采样、分析器、Canvas 和 RAF 调度；按真实能量平滑变化，暂停衰减，减少动态效果时静态，隐藏和不可见时停止绘制。
- src/App.tsx：正在播放和可视化预览使用光球背景；三个 Tab、三种形态、音源管理和音频引擎保持。
- src/main.tsx：载入迁移样式。
- src/Visualizer.test.tsx：新增真实采样驱动、暂停回落、静音和减少动态效果测试。

## 验证

- TypeScript / Vite 生产构建通过。
- 29 项测试通过，其中 5 项验证 Canvas 生命周期和声音响应。
- 浏览器已检查播放中的 DEF CON Radio 波形与双光球、音源列表、添加弹窗及暂停状态。
- AudioService 和 Tauri 窗口配置未修改，无新增音频实例、运行时依赖或独立动画循环。
- JS gzip 90.83 kB，CSS gzip 5.84 kB，比迁移前合计约增加 1.7 kB。

Windows 原生窗口的背景模糊和透明合成仍需工具链齐备后的实机验证；backdrop-filter 处理的是窗口内可见内容，不保证模糊窗口外的 Windows 桌面。

## 字体与图标调整

- 新增 src/typography.css：英文使用 Segoe UI Variable / Segoe UI，中文回退 Microsoft YaHei UI；统一标题、导航、正文和辅助信息的字号、行高与字重，保证离线可用。
- 新增 src/icons.tsx：原创双环品牌标记、圆润播放/暂停、电台、本地音乐、音量、收藏、添加和更多操作图标。其他图标复用已有 Lucide，统一约 1.65 的线宽。
- App.tsx、SourceLibrary.tsx 和 main.tsx 接入字体与图标；保留按钮语义、tooltip、键盘操作和原有业务逻辑。
- 构建与 29 项回归测试通过；浏览器已检查播放页与音源列表的排版、截断和图标识别。

后续加厚调整：常用图标线宽统一到 2.1，品牌与暂停图标采用饱满实形，标题和操作文字使用 semibold/bold。中文优先 PingFang SC；当前 Windows 已安装可变字体 Noto Sans SC，使用其真实 500/600 字重，避免微软雅黑缺少中间字重时回退过细。辅助中文同时提高字号和对比度。
