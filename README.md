# Orca Subscription Reset

一个 Orca 桌面端插件，在左下角状态栏显示 **Codex**、**Claude** 和 **Antigravity（Gemini）** 的每周用量、重置倒计时和北京时间。

默认显示效果：

```text
Codex 42% · 3h20m (8/12 16:00)
```

## 环境要求

- Windows
- Orca 桌面端 `1.4.300` 及以上

## 安装

### 方式一：命令行安装（推荐）

1. 在 Orca 中打开 **Settings → Plugins**，开启插件功能。
2. 在 Orca 终端里运行：

   ```powershell
   orca plugin install gch8295322/orca-subscription-reset
   ```

3. 终端会列出插件来源和所需权限，并给出一条带 `--approve` 的确认命令，核对无误后运行即可完成安装。

### 方式二：手动加载

1. 下载本仓库的 ZIP 压缩包并解压。
2. 在 Orca 的 **Settings → Plugins → Development folders…** 中选择包含 `orca-plugin.json` 的目录，审核后启用。

> 卸载只需在 **Settings → Plugins** 中移除本插件。如果之前隐藏了 Orca 自带的用量显示，右键状态栏重新勾选即可恢复。

## 设置

安装后进入 **Settings → Plugins → Subscription Reset** 调整：

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| 显示 Codex | 开启 | 显示 Codex 周用量与重置时间 |
| 显示 Claude | 关闭 | 显示 Claude 周用量与重置时间 |
| 显示 Antigravity（Gemini 周用量） | 关闭 | 显示 Antigravity 的 Gemini 周用量与重置时间 |
| 显示样式 | 紧凑 | 可切换 6 种状态栏格式（见下表） |
| 参考公开重置预告 | 开启 | 结合 [WhenReset](https://whenreset.dev/) 的公开重置预告计算倒计时；关闭后仅使用本机记录 |

可选显示样式：

| 样式 | 示例 |
| --- | --- |
| 紧凑（默认） | `Codex 42% · 3h20m (8/12 16:00)` |
| 极简 | `Codex 42% · 3h20m` |
| 仅时间 | `Codex 42% → 8/12 16:00` |
| 紧凑空格 | `Codex 42% 3h 20min · 8/12 16:00` |
| 中文精简 | `Codex 42% · 剩3时20分 (8/12 16:00)` |
| 完整 | `Codex 42% 重置倒计时 3小时 20分钟 重置于 8月12日 16:00` |

使用提示：

- **状态栏重复**：如果左下角同时出现两个 Codex 用量，右键状态栏取消勾选 Orca 原生的 **Codex 使用情况** 即可。
- **Antigravity 采集**：启用 Antigravity 显示时，建议保留 Orca 原生的 Antigravity 状态项，隐藏它可能会导致本地用量停止更新。

## 原理与权限

- **本地数据**：每 10 秒读取 `%APPDATA%\Orca\orca-usage-readings.json`，按北京时间（`Asia/Shanghai`）显示。
- **公开预告**：开启「参考公开重置预告」后，每 15 分钟查询一次 [WhenReset](https://whenreset.dev/)，若预告时间早于账户自身时间则优先显示。
- **权限**：`trusted-worker` 用于读取上述本地文件，`settings:own` 用于读取插件开关。

## 本地开发

```powershell
node --test usage.test.mjs
orca plugin validate .
```

## 致谢

公开重置预告数据由 [WhenReset](https://whenreset.dev/) 提供（[Codex](https://whenreset.dev/) · [Claude](https://whenreset.dev/claude) · [Antigravity](https://whenreset.dev/gemini)）。

## 许可证

[MIT](LICENSE)
