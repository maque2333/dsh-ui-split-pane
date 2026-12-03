# dsh-ui-split-pane

DSH 同一会话双栏：左侧只读浏览上下文，右侧保持官方正常对话，两栏独立滚动。纯浏览器插件，不依赖 `dsh-superagent`。

## 在 DSH 中安装

1. 打开 **插件 → 添加插件**。
2. 粘贴本仓库地址：

   ```text
   https://github.com/maque2333/dsh-ui-split-pane
   ```

3. 安装后启用；如提示需要重启 DSH，重启即可。
4. 插件页应出现一个独立的「同会话双栏」bundle。

CLI：

```bash
dsh plugin --profile desktop add \
  https://github.com/maque2333/dsh-ui-split-pane
```

## 兼容性

- DSH `>=0.2.1 <0.3.0`（在 DSH 0.2.2-rc.5、macOS 实测）。
- 无构建步骤，`lib/*.js` 直接加载。

## 许可

MIT。详见 [LICENSE](LICENSE)。
