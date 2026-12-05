# Ambient 功能大纲与功能架构

- 版本：V1.0
- 关联文档：01_Ambient_PRD_V1.0.md
- 产品范围：Windows 桌面灵动岛音乐播放器

## 1. 功能架构总览

Ambient 由四个面向用户的一级模块和一组系统支撑能力组成。

```text
Ambient
├── 01 灵动岛 Island
│   ├── 收缩状态 Collapsed
│   ├── 展开状态 Expanded
│   ├── 迷你状态 Mini
│   ├── 窗口拖动
│   ├── 置顶控制
│   └── 位置记忆
│
├── 02 播放中心 Player
│   ├── 播放 / 暂停
│   ├── 音量 / 静音
│   ├── 播放状态
│   ├── 音源切换
│   ├── 上一首 / 下一首
│   └── 播放进度
│
├── 03 音源管理 Sources
│   ├── Radio 网络电台
│   ├── Local 本地音乐
│   ├── Favorites 收藏
│   ├── Custom 自定义音源
│   └── Playlist 播放列表
│
├── 04 音频视觉 Visualizer
│   ├── Waveform 波形
│   ├── Spectrum 频谱
│   ├── Idle 静止状态
│   ├── Loading 缓冲状态
│   └── 视觉参数
│
└── 系统支撑能力
    ├── AudioService 音频核心
    ├── WindowService 窗口管理
    ├── Zustand 状态管理
    ├── 本地配置存储
    ├── 系统托盘
    └── 全局快捷键
```

## 2. 优先级定义

- P0：MVP 必须实现。
- P1：MVP 后优先完善。
- P2：后续增强。

## 3. 一级模块与二级功能

### 01 灵动岛 Island

| 功能 ID | 二级功能 | 描述 | 优先级 |
|---|---|---|---|
| I-01 | Collapsed | 收缩胶囊，显示音源、状态和可视化 | P0 |
| I-02 | Expanded | 展开控制面板 | P0 |
| I-03 | Mini | 极简控制形态 | P0 |
| I-04 | Toggle | 状态切换 | P0 |
| I-05 | Drag | 拖动窗口 | P0 |
| I-06 | Always on Top | 窗口置顶 | P0 |
| I-07 | Resize | 按状态调整原生窗口尺寸 | P0 |
| I-08 | Position Memory | 保存窗口位置 | P1 |
| I-09 | Startup | 开机启动 | P2 |

### 02 播放中心 Player

| 功能 ID | 二级功能 | 描述 | 优先级 |
|---|---|---|---|
| P-01 | Play | 播放当前音源 | P0 |
| P-02 | Pause | 暂停 | P0 |
| P-03 | Volume | 音量调整 | P0 |
| P-04 | Mute | 静音 / 恢复 | P0 |
| P-05 | Playback State | idle/loading/playing/paused/error | P0 |
| P-06 | Source Switch | 切换当前音源 | P0 |
| P-07 | Previous | 上一首，本地队列适用 | P1 |
| P-08 | Next | 下一首，本地队列适用 | P1 |
| P-09 | Seek | 本地歌曲进度拖动 | P1 |
| P-10 | Global Shortcut | 全局快捷键 | P1 |

### 03 音源管理 Sources

| 功能 ID | 二级功能 | 描述 | 优先级 |
|---|---|---|---|
| S-01 | Radio | 预置网络电台列表 | P0 |
| S-02 | Radio Play | 选择并播放电台 | P0 |
| S-03 | Local File | 选择本地音频文件 | P0 |
| S-04 | Local Play | 播放本地音频 | P0 |
| S-05 | Source Validation | 校验地址和文件 | P0 |
| S-06 | Favorites | 收藏和取消收藏 | P1 |
| S-07 | Custom URL | 添加自定义流地址 | P1 |
| S-08 | Playlist | 本地播放列表 | P1 |
| S-09 | Search | 搜索电台和本地曲目 | P1 |
| S-10 | History | 最近播放 | P2 |

### 04 音频视觉 Visualizer

| 功能 ID | 二级功能 | 描述 | 优先级 |
|---|---|---|---|
| V-01 | Waveform | 时域波形 | P0 |
| V-02 | Spectrum | 频域频谱柱 | P0 |
| V-03 | Mode Switch | 切换视觉模式 | P0 |
| V-04 | Playing Animation | 播放时实时变化 | P0 |
| V-05 | Pause Decay | 暂停后平滑衰减 | P0 |
| V-06 | Loading State | 缓冲状态视觉 | P0 |
| V-07 | Intensity | 动画强度设置 | P2 |
| V-08 | FPS | 帧率设置 | P2 |

## 4. 音源能力矩阵

| 能力 | 网络电台 | 本地音乐 |
|---|---|---|
| 播放 | 支持 | 支持 |
| 暂停 | 支持 | 支持 |
| 音量 | 支持 | 支持 |
| 静音 | 支持 | 支持 |
| 上一首 / 下一首 | 通常不支持 | 支持（队列） |
| 进度条 | 通常不支持 | 支持 |
| 歌曲元数据 | 取决于流元数据 | 取决于文件标签 |
| 实时可视化 | 取决于 CORS 和解码能力 | 支持（兼容格式范围内） |
| 断流恢复 | 需要处理 | 不适用 |
| 文件丢失 | 不适用 | 需要处理 |

## 5. 导航与信息组织

展开面板内采用轻量 Tab：

- Now Playing：当前播放和主要控制。
- Sources：电台、本地音乐、收藏和自定义音源。
- Visualizer：波形、频谱和显示选项。
- Settings：窗口、快捷键、主题和应用设置。

收缩状态不展示复杂导航，只显示必要播放信息。

## 6. 关键功能规则

### 6.1 单窗口约束

- 整个应用只创建一个 Tauri 主窗口。
- Collapsed、Expanded、Mini 是同一窗口的 UI 状态。
- 原生窗口尺寸由 WindowService 统一管理。
- 不为每个状态创建独立窗口。
- M1 不实现独立设置窗口。

### 6.2 音频核心约束

- 全局唯一 AudioService。
- 全局唯一 HTMLAudioElement。
- 全局唯一 AudioContext。
- AnalyserNode 由 AudioService 管理。
- 组件不得自行创建音频核心。
- UI 卸载或状态切换不得销毁音频核心。

### 6.3 可视化规则

- Waveform 使用时域数据。
- Spectrum 使用频域数据。
- 不允许以随机数模拟音频反馈。
- 可视化错误不能影响音频播放。
- 收缩或隐藏时可降低绘制频率。

## 7. 版本规划

| 版本 | 模块 | 交付 |
|---|---|---|
| V0.1 | Island | 窗口、状态、动画、拖动 |
| V0.2 | Player + Sources | 双音源和播放控制 |
| V0.3 | Visualizer | 波形和频谱 |
| V0.4 | Sources + System | 收藏、列表、托盘、快捷键 |
| V1.0 | 全部 | 稳定性、设置和发布 |

## 8. 研发拆分建议

1. 先完成 WindowService 和灵动岛状态。
2. 再完成 AudioService 和双音源。
3. 再完成 AnalyserNode 与 Canvas 可视化。
4. 最后完善收藏、列表、托盘和快捷键。

不要在 M1 阶段提前实现数据库、复杂音源管理或多窗口。
