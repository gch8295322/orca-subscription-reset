# Orca Subscription Reset

在 Orca 左下角看订阅周用量、剩余时间和北京时间。支持 **Codex、Claude、Antigravity（Gemini）**，默认只显示 Codex。

```text
Codex 42% 重置倒计时 3小时 20分钟 重置于 8月12日 16:00
```

## 快速安装

适用于 Windows 上的 Orca 桌面版 1.4.300 及以上。无需构建或安装 npm 依赖。

1. 在 **Settings → Plugins** 开启插件功能。
2. 在 Orca 终端运行以下命令。核对来源和权限后，按提示执行带有本次 `--approve` 指纹的命令。

   ```powershell
   orca plugin install gch8295322/orca-subscription-reset
   ```

3. 在 **Settings → Plugins → Subscription Reset** 选择要显示的服务。若 Codex 重复，右键状态栏取消原生 **Codex 使用情况**。建议保留原生 Antigravity，隐藏它可能会停止采集。

也可以下载 ZIP，解压后在 **Development folders…** 选择包含 `orca-plugin.json` 的目录，审核后启用。卸载时在 Plugins 中移除插件，勾回原生用量项即可。

## 时间从哪里来

- 每 10 秒读取 Orca 本机默认账户的[用量记录](https://github.com/stablyai/orca/blob/main/src/shared/agent-usage/rate-limits/usage-readings-types.ts)。记录写入可能延迟几分钟。只显示周用量，时间按 `Asia/Shanghai` 换算。
- Codex 每 15 分钟查询 [T Salon 公开预告](https://www.tsalon.tech/en/whenreset/)，取账户重置和明确预告中较早的未来时间。没有有效预告时使用账户时间。关闭“参考 Codex 公开重置预告”即可完全离线。
- Claude 和 Antigravity 只使用各自的本机记录。缺少数据时显示“获取失败”，过期记录显示“已过期”。

## 权限

`trusted-worker` 以当前用户身份运行。`settings:own` 用于读取插件自身的开关。插件读取 `%APPDATA%\Orca\orca-usage-readings.json`，不读取登录凭据，不上传本地数据，不修改 Orca 安装文件。

开发检查用 `node --test usage.test.mjs` 和 `orca plugin validate .`。插件免费使用。
