# Ambient 产品设计文档包 V1.0

本压缩包包含 Ambient 桌面灵动岛音乐播放器的四份独立 Markdown 文档。

## 文件清单

1. `01_Ambient_PRD_V1.0.md` — 产品需求文档
2. `02_Ambient_Feature_Architecture_V1.0.md` — 功能大纲与功能架构
3. `03_Ambient_UE_V1.0.md` — 信息架构、页面结构、用户流程与交互规则
4. `04_Ambient_UI_UX_Spec_V1.0.md` — UI 视觉规范与 UX 体验规范

## 已确认的核心架构决策

- Windows 优先，Tauri 2 + React + TypeScript。
- 单 Tauri 窗口，不提前实现多窗口。
- 同一窗口内通过前端布局切换 Collapsed / Expanded / Mini。
- 唯一 AudioService、HTMLAudioElement 和 AudioContext。
- 网络电台 + 本地音乐。
- Waveform + Spectrum 实时音频可视化。
- 深色极简、低饱和紫色、低干扰桌面体验。

## 建议阅读顺序

PRD → 功能架构 → UE → UI/UX 规范。

文档中的尺寸、帧率和性能指标为初始设计目标，需在 Windows 实机开发与测试中验证。
