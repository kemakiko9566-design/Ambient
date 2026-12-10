# Edge Docking — Ambient Core

基线：origin/main `6f03f5c`。开发分支：feature/window-docking。没有引入插件、音频实例或第三方依赖。

拖到顶部工作区 12 logical px 附近吸附；继续向上推 12 px 收入边缘。向下超过 28 px 脱离，避免单阈值抖动。隐藏后实际 Tauri 窗口高度为 5 logical px，触发条按用户选择采用深紫 #251B32；悬停确认 180 ms 后滑出，移开 550 ms 后收回。动画约 200 ms，可反向中断；减少动态效果时不循环动画。

窗口使用 availableMonitors/workArea 和物理鼠标坐标；位置/尺寸使用 PhysicalPosition/PhysicalSize。顶部任务栏场景把原生 viewport 裁至工作区内，避免透明窗口盖在任务栏上；内容的平移仅与实际原生 viewport 裁剪同步，隐藏不是纯 CSS。左右/底部工作区边界限制位置。跨 DPI 的阈值和触发高度按目标显示器缩放。

停靠不改变展开/收缩状态。已隐藏窗口保持完整布局尺寸的独立记录，而不是把 5px 当成播放器高度。位置在拖动完成后保存在 ambient-window-position-v1；无效数据、显示器移除与工作区变化会恢复到可达区域。配置写入失败不影响播放。原生位置/尺寸调用失败尝试恢复完整可见窗口，失败的尺寸修改不提交播放界面状态。

拖动保留 pointer capture，pointer-up/cancel 结束手势，事件和原生写入串行/合并；显示器拓扑未变化时不打断动画，原生 viewport resize 不反向触发环境恢复。隐藏时 Canvas 取消 RAF/采样，岛体 inert/content-visibility:hidden，音频服务保持原样。编辑输入或打开对话框时不因移开鼠标自动收回。

修改：src/docking.ts（独立状态/几何/生命周期），src/window.ts（原生桥接与恢复），src/dockingView.ts（低频可见性订阅/样式），src/docking.css，App.tsx（自然拖动/进入离开），Visualizer.tsx（暂停隐藏采样），main.tsx（样式），Tauri capability（读取显示器/鼠标）。没有模式切换按钮。

验证记录：

- 69 项 Vitest 测试通过，含 13 项停靠状态/工作区/DPI/恢复测试、4 项原生桥接测试、隐藏 Canvas 生命周期，以及频谱直接切换/状态反馈回归测试。
- 浏览器实播 QA：54px 吸附、5px 隐藏、悬停/离开/拖离、持久化恢复通过；本地 WAV 播放过程中仍只有一个 Audio 实例且播放时间持续增长；无 pageerror。
- TypeScript/Vite 构建通过。
- Windows Core 提交 68f7238 的独立构建成功：https://github.com/kemakiko9566-design/Ambient/actions/runs/48458178434 。EXE 产物 SHA-256 与 GitHub digest 一致。原生读取已确认隐藏 HWND 高度为 5px、唤出为完整高度，播放中的音频实例仍为一个；完整原生交互验收继续记录。

用户追加确认的界面要求已保留在本分支：“正在播放”命名为“此刻”，移除独立可视化页签，点击图形选择波形/频谱。支持分析时显示真实音频；不支持采样时以明确标注的“播放状态”指示反馈，暂停/隐藏时停止，不使用“播放不支持”的提示。此 UI 调整不属于插件。

触发条后续视觉确认：128×5 logical px、不透明深紫 #251B32，增加识别度；实际原生窗口的隐藏高度仍为 5 logical px。

隐藏窗口可能在显示器断开时被 OS 移到另一屏，而未产生 DPI 事件。原生悬停进入前按需重新读取显示器工作区并恢复可见位置；移开或清理时使迟到读取失效，没有后台显示器轮询。

用户关闭窗口置顶时，隐藏触发区及其唤出期间临时保持置顶，避免被最大化窗口盖住；向下拖离后恢复用户的置顶偏好，配置值不被改写。

原生验收必须另外记录：真实拖动与 pointer capture、5px HWND 输入区域、悬停和反向动画、布局切换、播放连续性、100/125/150/200% DPI、多显示器/任务栏各位置、睡眠/显示器移除、重启恢复。没有针对这些场景更改 OS 设置。

回滚可撤销 docking 分支提交，旧 source/preferences key 未改变。新位置 key 由旧版本忽略。若原生 API/权限失败，优先恢复可见窗口而非停用音频。
