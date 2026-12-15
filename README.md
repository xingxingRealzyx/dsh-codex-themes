# Codex themes

DeepSeek Harness Web GUI 的 Codex 风格配色主题插件：在 **设置 → 通用设置** 中新增一个
**主题 / Themes** 分组，提供 9 套即时生效的配色预设：

| 主题 | Surface | Accent | Ink |
| --- | --- | --- | --- |
| **Matrix**（重点） | `#040805` | `#1eff5a` | `#b8ffca` |
| Codex | `#111111` | `#0169cc` | `#fcfcfc` |
| One Dark | `#282c34` | `#4d78cc` | `#abb2bf` |
| Catppuccin Mocha | `#1e1e2e` | `#cba6f7` | `#cdd6f4` |
| Tokyo Night | `#1a1b26` | `#3d59a1` | `#a9b1d6` |
| Nord | `#2e3440` | `#88c0d0` | `#d8dee9` |
| Dracula | `#282a36` | `#ff79c6` | `#f8f8f2` |
| Gruvbox | `#282828` | `#458588` | `#ebdbb2` |
| Monokai | `#272822` | `#99947c` | `#f8f8f2` |

Matrix 的配色取自 Codex 主题目录：近黑绿底 `#040805`、侧栏 `#020402`、荧光绿强调色
`#1eff5a`、薄荷绿正文 `#b8ffca`、差异删除红 `#fa423e`，并为代码高亮提供同色系的
霓虹绿阶（keyword `#1eff5a`、function `#6cff95`、comment `#5d8a68` 等）。
卡片预览额外带一层轻微扫描线，强化 Matrix 辨识度；其余 8 套预设的界面令牌会在
保持官方核心色（surface / accent / ink）的同时，对低对比文本色做可读性提升。

## 大肥鱼叠加层

设置中另有 **大肥鱼叠加层 / Fish overlay** 分组（位于“主题”分组下方），内置 4 张
透明底 **大肥鱼 PNG**。选中后会绘制在**对话列（centerCol）的背景层**，并把对话根节点
背景设为透明，因此大肥鱼位于所有对话文字与控件的下方，**不会遮住文字**，
文字选择、滚动和按钮点击都不受影响。

- **移动**：拖动右上角的圆形移动手柄（十字箭头）即可在对话列内任意移动，
  自动限制在可见范围内；手柄聚焦后可用方向键移动（`Shift` 加速）。
- **缩放**：拖动右下角的圆形手柄放大缩小；移动手柄或缩放手柄聚焦后也可用
  `+` / `-` 缩放。
- **保存布局**：位置（相对对话列的归一化坐标）与缩放比例写入 `localStorage`
  （键 `dsh.codex-themes.overlay.layout`），刷新/重启、切换不同大肥鱼以及窗口或
  侧栏尺寸变化后都会恢复，并保持可见。
- 选择“不叠加 / None”即可隐藏图层；选择保存在 `dsh.codex-themes.overlay`，
  与主题预设互相独立。插件停用时会完整还原对话列背景与外层属性。

| 睡衣鲸鲸 (Deepsleep) | 挥手鲸鲸 (Waving) | 女仆鲸鲸 (Maid) | 水手鲸鲸 (Sailor) |
| --- | --- | --- | --- |
| ![睡衣鲸鲸](assets/fish/pajama.png) | ![挥手鲸鲸](assets/fish/plaid.png) | ![女仆鲸鲸](assets/fish/maid.png) | ![水手鲸鲸](assets/fish/sailor.png) |

素材来源：**蓝色大肥鱼** (<https://xn--pssy23gqgbz2d718b.com/>) 公开档案中
**@MX1951** 的「一些肥鱼」系列 02 / 04 / 05 / 07 号作品，站内授权标注为
**CC0 公共领域**。原图为白底 PNG，本仓库内的版本已去白底、裁边、缩放到 560px 高，
输出 8 位 RGBA PNG（背景与四角 alpha 为 0）；逐张来源与处理说明见
[assets/fish/README.md](assets/fish/README.md)。如权利人需要更正或下架，请通过
站点版权渠道联系。

## 功能

- **Codex 式主题画廊**：设置面板中的卡片网格，每张卡片带有该主题的迷你界面预览
  （侧栏、正文、强调色、输入框）以及选中勾选标记；Matrix 卡片带“推荐”徽标。
- **即时切换**：点击卡片立即把整套配色作为 `ctx.theme.overrideTokens` 层叠加到
  深色底板上，同时把 Host 主题偏好设为内置 `dark`；每个令牌同时提供 light/dark
  值，当前主题服务与界面无需刷新。
- **抗 Host 同步**：因为叠加的是 override 层而不是自定义 preference，修改字号/字体、
  设置重连或其他 Host 设置同步触发的 `ThemeRuntime.adopt()` 都不会把预设冲掉。
- **完整令牌覆盖（181 个）**：覆盖全部 `--dsw-alias-*`、`--dsw-specific-*`，
  以及 `--dsw-menu-surface-fill`、onboarding 令牌与 Shiki 代码高亮变量
  （`--shiki-token-*`）。差异、卡片、按钮、提示、toast、tooltip、滚动条、
  侧栏玻璃与着色都已覆盖。静态文件类型图标/ANSI 颜色与 onboarding 渐变色
  保持内置，不在主题层覆盖。
- **保留内置外观**：浅色、深色与跟随系统仍由上方“外观 (Appearance)”一栏管理。
  预设激活时：
  - 点击“外观”里的 **浅色 / 跟随系统** 会移除预设并切换到对应内置外观；
  - 点击画廊底部的 **恢复内置外观 / Use built-in appearance** 会移除预设层并回到内置深色；
  - “外观”里的深色本来就是当前底板，因此单独点击深色不会移除预设，请用重置按钮。
- **记住选择**：预设选择保存在当前浏览器的 `localStorage`
  （键 `dsh.codex-themes.preference`），刷新或重启后恢复；不同浏览器互不同步。
  插件停用后选择记录保留，再次启用可恢复；活动主题层随插件停用移除。
- **大肥鱼叠加层**：4 张透明底 PNG 可任选其一（或选“不叠加”），绘制在对话文字底层的
  背景中；用右上角移动手柄拖动、右下角手柄或 `+/-` 缩放；选择、位置与大小按浏览器记住，
  插件停用即移除图层。

## 安装

本目录是标准 DSH bundle（`dsh.bundle.patch` + `dsh.client`）。

GitHub 直装：

```sh
dsh plugin --profile desktop add https://github.com/xingxingRealzyx/dsh-codex-themes
```

也可以在 **Plugins → Add plugin** 中填入上面的 GitHub 地址或选择本地目录。
当前桌面 profile 已通过 Plugin Manager 以本地目录安装：

- UI：**Plugins → Add plugin**，选择本目录
- 或 CLI：`dsh plugin --profile desktop add /path/to/dsh-codex-themes`

启用后的入口：**Settings → General → Themes**（中文界面：**设置 → 通用设置 → 主题**）。

## 实现说明

- Host 半边 `index.js` 为空；全部逻辑在浏览器半边 `client.js`。
- 预设以命名空间 id（`codex-themes:<id>`）注册到 `ctx.theme` 供检视与主题服务使用，
  但实际切换不调用 `setTheme(<custom id>)`，而是：
  1. 若当前 Host preference 不是 `dark`，调用 `ctx.theme.setTheme('dark')`；
  2. 调用 `ctx.theme.overrideTokens('@local/dsh-codex-themes:active', { 令牌: { light, dark } })`
     叠加该预设的 181 个令牌；
  3. 把预设 id 写入 `localStorage`。
- 监听 `theme/change`：当 Host preference 离开 `dark`（用户选择浅色/跟随系统或外部同步）
  时移除预设层并清除记录；纯字体/字号变化不离开 `dark`，预设保持。
- 启动时等 `ui-theme` 的 configForms 状态离开 `loading` 后再恢复已保存预设，
  避免与 Host 初始偏好加载竞争。
- 主题令牌由紧凑的 Codex 风格核心色板（surface / ink / accent / semantic colors）
  在运行时通过 sRGB 混色推导，全部为具体颜色值，不依赖内置浅/深色板的同名值；
  `ensureContrast()` 保证正文/次级/提示/代码注释及主按钮文字达到 4.5:1 对比度。
- 仅依赖浏览器模块表中的 `react`，不导入任何 DSH Client 包；界面 chrome 只使用
  `--dsw-alias-*` 令牌，字面色仅用于主题预览图与图标。
- 冒烟测试：`node tests/smoke.mjs`。

## 文件

- `client.js` 浏览器半边（主题定义、令牌生成、override 切换、设置分组 UI）
- `index.js` Host 空入口
- `cordis.patch.yml` 插件行
- `locale/` 插件标题与描述（en / zh）
- `icon.svg` 透明底 36×36 图标
- `assets/fish/` 4 张大肥鱼透明底 PNG 及来源/授权说明
- `tests/smoke.mjs` 加载契约、令牌对比度与逻辑冒烟测试
