# 海盗要塞 · 3D 试看 Demo

**直接双击打开：[3D海盗要塞-试看.html](../3D海盗要塞-试看.html)**（单文件离线，约 2.19 MB）

这个 Demo 只用来确认 3D 视觉方向：双海岛要塞、三档战船“小兵”、红蓝辨色和炮击动画。它**不是完整答题游戏**，没有题目、血量结算和胜负规则；原来可上课用的 2D 版 `历史海岛攻防.html` 保留不动，等 Demo 通过后再把 3D 场景接进正式版。

![3D 海盗要塞总览](../tests/screenshots/demo-overview-1920.png)

## 可以看什么

- **双要塞**：红方在左、蓝方在右，两座岛各有主塔、侧塔、瞭望塔、城门、城墙、大炮、队色旗、棕榈、岩礁、码头小船和 Barrel/Crate 等杂物。城墙与塔楼经过红/暖、蓝/冷染色，区别更明显。
- **三档战船小兵**：稳守“铁甲船”、强攻“快帆船”、奇袭“重炮船”，点击底部按钮会同时替换红蓝两边的船型。
- **三个镜头**：全岛、城堡、战船。拖动鼠标也可以自由看角度。
- **开炮演示**：底部“红方开炮 / 蓝方开炮”会出一艘重炮船（或当前所选船型），开到中央海面，打三发带尾焰的炮弹；命中时有闪光、要塞震动、`-7` 飘字与水面反光。演示完自动回位。开炮期间按钮会暂时禁用。
- **自动巡游**：最右按钮切换相机的缓慢自动旋转。

## 操作

- 用桌面版 **Edge / Chrome** 双击打开 HTML。需要浏览器开启 WebGL 2（通常默认开启，建议有硬件加速）。
- 鼠标拖动旋转，滚轮缩放，右键拖动平移；触摸屏上单指旋转、双指缩放/平移（与 Three.js OrbitControls 一致）。
- 底部按钮：`镜头`（全岛 / 城堡 / 战船）、`小兵`（铁甲船 / 快帆船 / 重炮船）、`红方开炮 / 蓝方开炮`、`自动巡游`。
- 按钮的中文显示均在页面内，不联网，不用安装任何软件。

## 素材与限制

- 使用 Kenney **Pirate Kit 2.1**（CC0 1.0，可免费用于个人、教学和商业用途，无需署名；本项目仍标注素材来源）。模型与贴图来自 `kenney_pirate-kit/Models/GLB format/`，内嵌 **28 个 GLB + colormap.png**；Three.js 0.187.0 通过 esbuild 打包为内联脚本。原始素材包本身不纳入 git。
- **素材包里没有现成的人形士兵模型**。这个 Demo 里“小兵”= 三档战船：铁甲船用 `ship-pirate-small`、快帆船用 `ship-pirate-medium`、重炮船用 `ship-pirate-large`。如果你希望“小兵”必须是真正的人形海盗，需要另选一批人形低模/2D 纸片素材，或另外补建角色。
- 炮击动画中的 `-7` 只是固定演示数字，**不会真的扣血、破城或记分**。三发炮弹只为展示命中反馈。
- 当前只在 Chromium 无头软件渲染（SwiftShader）和 1600×900、1920×1080、1366×768 桌面窗口里验证过，教室一体机的真实 GPU 性能和触摸手感还需现场确认。软件渲染下截图会比较慢，但不影响正常电脑上的实时表现。
- 试看页是固定场景与 UI；**不是**最终版的完整课堂流程（没有题目、选档、计时、结算、全屏对局、冷却等）。

## 重新生成与验证

需要 Node.js 22 和 Python 3.13 + Playwright（仅开发用；给教室的 HTML 不需要这些）：

```powershell
npm install
node demo/build-demo.cjs
& 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' demo/check_demo.py
```

- `npm install` 按 `package.json` 安装 `three` 与 `esbuild`（仅在开发者机器上需要）。
- `node demo/build-demo.cjs` 重新生成根目录的 `3D海盗要塞-试看.html`；会打印模型数、原始 GLB 大小和内嵌后 HTML 大小。
- `demo/check_demo.py` 用 Playwright 打开 HTML，切换全岛/城堡/战船镜头，选择重炮船并让红方开炮，检查 `hits === 3`、退出开炮忙碌状态并保存 `tests/screenshots/demo-*.png`。
- 目检截图：`demo-overview-1920.png`、`demo-castle-1600.png`、`demo-flight-1600.png`、`demo-burst-1600.png`、`demo-burst2-1600.png`、`demo-overview-1366.png`。飞行与命中帧是临时调试冻结画面所得；实际正式演示仍是实时动画。

## 源文件

| 路径 | 说明 |
| --- | --- |
| `demo/template.html` | Demo 页面骨架：全屏 3D 画布、标签、底部控制条、加载/错误遮罩 |
| `demo/main.js` | Three.js 场景与交互：海面、天空、海岛、要塞、战船、镜头、开炮与粒子 |
| `demo/build-demo.cjs` | 用 esbuild 打包 JS、内嵌 GLB 与贴图为单个 HTML |
| `demo/check_demo.py` | 无头浏览器冒烟/截图脚本 |
| `3D海盗要塞-试看.html` | 给用户试看的单文件成品 |
| `tests/screenshots/demo-*.png` | 试看与验证截图 |
