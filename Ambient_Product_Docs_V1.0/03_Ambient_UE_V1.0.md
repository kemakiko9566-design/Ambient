# Ambient UE 用户体验与交互设计文档

- 版本：V1.0
- 关联文档：PRD V1.0、功能架构 V1.0
- 目标：定义信息架构、页面结构、用户流程、交互规则和异常状态

## 1. UE 设计原则

1. 低干扰：默认收缩，不主动打断工作。
2. 快速操作：常用播放操作尽量一步完成。
3. 状态可见：播放、暂停、加载、异常清晰可辨。
4. 操作一致：所有 UI 共用统一音频核心。
5. 可预测：不突然展开、不意外切歌、不擅自自动播放。
6. 容错优先：网络异常或可视化失败不能导致应用崩溃。

## 2. 信息架构 IA

```text
Desktop
└── Ambient Island（唯一 Tauri 窗口）
    ├── Collapsed 收缩状态
    ├── Expanded 展开状态
    │   ├── Now Playing
    │   ├── Sources
    │   │   ├── Radio
    │   │   ├── Local
    │   │   ├── Favorites
    │   │   └── Custom
    │   ├── Visualizer
    │   │   ├── Waveform
    │   │   └── Spectrum
    │   └── Settings
    └── Mini 迷你状态
```

## 3. 页面与状态定义

| ID | 页面 / 状态 | 核心内容 | 入口 |
|---|---|---|---|
| UE-01 | Collapsed | 音源名、播放状态、波形、快捷控制 | 默认 |
| UE-02 | Expanded | 当前播放、Tab 导航、音源入口 | 点击灵动岛 |
| UE-03 | Now Playing | 音源信息、播放控制、音量 | 默认展开内容 |
| UE-04 | Sources | Radio / Local / Favorites / Custom | Sources Tab |
| UE-05 | Radio Browser | 分类、搜索、电台列表、收藏 | Radio |
| UE-06 | Local Library | 文件导入、歌曲列表 | Local |
| UE-07 | Visualizer | Waveform / Spectrum 切换和设置 | Visualizer Tab |
| UE-08 | Settings | 窗口、主题、快捷键 | Settings Tab |
| UE-09 | Mini | 最小化播放控制和状态 | Mini 操作 |

## 4. 灵动岛状态机

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: 点击岛体
    Expanded --> Collapsed: 点击收缩
    Expanded --> Mini: 选择迷你模式
    Mini --> Expanded: 点击展开
    Mini --> Collapsed: 恢复默认
```

状态说明：
- Collapsed：默认状态，桌面占用最小。
- Expanded：展示主要控制和内容入口。
- Mini：保留最少的播放状态与操作。

以上均是同一个 Tauri 窗口内的前端状态，不是多个原生窗口。

## 5. 核心用户流程

### 5.1 首次启动

```mermaid
flowchart TD
    A[启动 Ambient] --> B[显示收缩灵动岛]
    B --> C{是否存在上次使用的音源}
    C -->|有| D[显示上次音源信息]
    C -->|无| E[显示首次使用提示]
    D --> F[等待用户操作]
    E --> G[用户展开面板]
    G --> H[选择 Radio 或 Local]
    H --> I[选择音源]
    I --> J[开始播放]
```

首次启动默认不自动播放。若用户在设置中主动开启恢复播放，后续版本再支持按偏好恢复。

### 5.2 网络电台播放

```mermaid
flowchart TD
    A[点击灵动岛] --> B[展开面板]
    B --> C[Sources]
    C --> D[Radio]
    D --> E[浏览或搜索电台]
    E --> F[选择频道]
    F --> G[加载音源]
    G --> H{加载成功}
    H -->|是| I[进入 Playing]
    H -->|否| J[显示错误和重试]
    I --> K[显示实时可视化]
    K --> L[收缩灵动岛]
```

### 5.3 本地音乐播放

```mermaid
flowchart TD
    A[Sources] --> B[Local]
    B --> C[选择导入文件]
    C --> D[系统文件选择器]
    D --> E[校验文件和格式]
    E --> F{可播放}
    F -->|是| G[加入本地列表]
    F -->|否| H[显示不支持或无法访问]
    G --> I[播放]
    I --> J[显示歌曲信息]
    J --> K[显示波形或频谱]
```

### 5.4 UI 状态切换

```mermaid
flowchart TD
    A[正在播放] --> B[用户点击灵动岛]
    B --> C[更新前端状态]
    C --> D[WindowService 调整原生窗口尺寸]
    D --> E[布局和动效过渡]
    E --> F[音频继续播放]
```

## 6. 页面结构与线框

### 6.1 收缩状态 Collapsed

```text
╭────────────────────────────────────────────╮
│  ◉  SomaFM · DEF CON       LIVE    〰〰〰   │
╰────────────────────────────────────────────╯
```

展示：
- 当前音源图标或类型图标。
- 频道名或歌曲名。
- LIVE / PLAYING / PAUSED 状态。
- 实时波形或静态状态图形。
- 可选播放/暂停快捷按钮。

交互：
- 点击主体空白区域：展开。
- 点击播放按钮：只控制播放，不触发展开。
- 拖动指定区域：移动窗口。

### 6.2 展开状态 Expanded

```text
╭──────────────────────────────────────╮
│ AMBIENT                         ⚙  − │
│                                      │
│ [Now Playing] [Sources] [Visualizer] │
│                                      │
│ NOW PLAYING                          │
│ DEF CON Radio                        │
│ Electronic / IDM                     │
│                                      │
│           〰〰〰〰〰〰                  │
│                                      │
│        ◀      ❚❚      ▶              │
│                                      │
│  Waveform       Spectrum       🔊    │
╰──────────────────────────────────────╯
```

结构：
1. 顶部：品牌、设置、收缩按钮。
2. 导航：Now Playing、Sources、Visualizer。
3. 主内容：随当前 Tab 变化。
4. 底部：播放控制和音量。

### 6.3 Sources 页面

```text
╭──────────────────────────────────────╮
│ SOURCES                              │
│ [Radio] [Local] [Favorites] [Custom] │
│                                      │
│ Search...                            │
│                                      │
│ ELECTRONIC                           │
│ ┌──────────────────────────────────┐ │
│ │ DEF CON Radio              Play  │ │
│ │ Groove Salad               Play  │ │
│ │ Space Station Soma         Play  │ │
│ └──────────────────────────────────┘ │
│                                      │
│ [+ Add custom source]                │
╰──────────────────────────────────────╯
```

电台列表字段：
- 名称。
- 类型或标签。
- 当前是否播放。
- 播放按钮。
- 收藏按钮。

### 6.4 Local 页面

```text
╭──────────────────────────────────────╮
│ LOCAL MUSIC                          │
│                                      │
│ [+ Import files]  [Import folder]    │
│                                      │
│ RECENTLY ADDED                       │
│ Song name          Artist      Play  │
│ Song name          Artist      Play  │
│ Song name          Unknown     Play  │
╰──────────────────────────────────────╯
```

首版可以先实现文件选择和播放，不强制要求完整文件夹扫描、标签编辑和复杂资料库索引。

### 6.5 Visualizer 页面

```text
╭──────────────────────────────────────╮
│ VISUALIZER                           │
│                                      │
│ DISPLAY MODE                         │
│ [ Waveform ]       [ Spectrum ]      │
│                                      │
│ PREVIEW                              │
│           〰〰〰〰〰〰                  │
│                                      │
│ Animation Intensity                  │
│ ━━━━━━━━━━━━━●━━                    │
│                                      │
│ Frame Rate     [30 FPS] [60 FPS]     │
╰──────────────────────────────────────╯
```

MVP 可以先提供模式切换；动画强度和帧率设置可以后续加入。

## 7. 交互规则

| 控件 / 区域 | 操作 | 结果 |
|---|---|---|
| 灵动岛主体 | 单击 | Expanded / Collapsed 切换 |
| 播放按钮 | 单击 | Play / Pause |
| 收缩按钮 | 单击 | 回到 Collapsed |
| Mini 按钮 | 单击 | 进入 Mini |
| Mini 主体 | 单击 | 展开 |
| Sources Tab | 单击 | 显示音源管理 |
| Radio 项 | 单击 | 加载并播放电台 |
| Local 导入 | 单击 | 打开文件选择器 |
| Visualizer Tab | 单击 | 显示视觉设置 |
| Waveform | 单击 | 切换到波形模式 |
| Spectrum | 单击 | 切换到频谱模式 |
| 音量滑块 | 拖动 | 调整音量 |
| Esc | 按下 | 收缩到 Collapsed |
| 拖动区 | 拖动 | 移动窗口 |

鼠标悬停仅提供轻量提示，不自动展开完整控制面板，避免工作时误触。

## 8. 播放状态与视觉状态

| 播放状态 | UI 表现 | 可视化行为 |
|---|---|---|
| Idle | 显示待播放提示 | 静态 |
| Loading | 显示加载提示 | 缓冲反馈 |
| Playing | 显示音源和播放状态 | 实时波形/频谱 |
| Paused | 显示暂停 | 平滑衰减至静止 |
| Error | 显示错误和重试 | 停止动态绘制 |

## 9. 异常与边界处理

| 场景 | 提示 | 处理 |
|---|---|---|
| 网络断开 | Connection Lost | 保留音源信息，允许重试 |
| 流地址无效 | Invalid Source | 不进入播放状态 |
| 缓冲超时 | Stream Timeout | 显示重试入口 |
| 文件不存在 | File Missing | 提示重新选择 |
| 格式不支持 | Unsupported Format | 展示支持格式说明 |
| 音频分析失败 | Visualizer Unavailable | 继续播放音频 |
| 窗口调整失败 | Layout Fallback | 保持当前可用布局 |
| 重复点击播放 | Loading / Playing | 防止重复创建播放任务 |

## 10. 关闭、隐藏与退出的语义

必须区分：
- 收缩：窗口变小，音频继续。
- 隐藏控制面板：隐藏复杂内容，音频继续。
- 退出应用：停止播放、释放音频资源并退出进程。

不要让普通关闭操作意外终止播放。MVP 应明确提供退出应用入口。

## 11. 可用性验收

- 常用播放控制在收缩或展开状态下均可快速触达。
- 交互区域不重叠。
- 拖动窗口不会误触播放按钮。
- UI 切换期间播放不中断。
- 网络和本地音源的控制能力差异明确。
- 所有加载、错误和暂停状态均有可见反馈。
