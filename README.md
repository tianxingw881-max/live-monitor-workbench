# 直播监控工作台

一个在本机运行的抖音、快手直播录制工作台。界面包含监控总览、账号管理、录制素材、评论时间轴、数据分析、运行日志和采集设置；高光雷达可把重点弹幕加入高光清单。

![模拟数据下的直播监控工作台预览](新版界面预览.png)

## 下载与打开

在 [Releases](https://github.com/tianxingw881-max/live-monitor-workbench/releases) 下载 `live-monitor-workbench-mac-arm64.zip`，解压后双击 `直播录制台.app`。适用于 Apple 芯片 Mac。首次打开若 macOS 提示来源未验证，请在 Finder 中右键应用并选择「打开」。

首次使用需要在应用打开的专用浏览器里登录抖音或快手。录制前在工作台选好保存文件夹，填写真实直播间地址。每路录制开始时，需要在浏览器分享窗口选择对应的直播间标签页，并按需勾选标签页音频。完整步骤见 [使用说明](使用说明.md)。

## 保存内容

每场录制生成一个 `.webm` 录像和五个配套文件：`.json` 时间轴、`_弹幕.csv`、`_数据.csv`、`.srt` 字幕和 `_给AI阅读.md`。时间轴记录浏览器页面实际显示的弹幕、在线人数、点赞和累计观看；高光标记也可导出。多路录制各自保存，通过 `startAt` 对齐。

## 从源码构建

需要 macOS、Xcode Command Line Tools、`curl` 和 `unzip`。运行：

```sh
./build-macos.sh
```

脚本会下载固定版本的官方 Chrome for Testing，生成 `dist/直播录制台.app`。已有对应浏览器时，可设置 `CHROME_FOR_TESTING_APP` 为 `Google Chrome for Testing.app` 的路径，跳过下载。源码中的扩展也可在 Chromium 的扩展管理页以「加载已解压的扩展程序」方式载入。

可用 `node tests/smoke.mjs --packaged` 做本机模拟录制检查；测试不会访问真实直播间。仓库中的界面预览也来自模拟数据。

## 采集边界

直播页结构可能变化。页面没有显示的数据无法采集，采集设置支持填写 CSS 选择器。浏览器分享窗口必须由使用者逐路确认，无法在无人操作时自动开始录屏。录制期间保持工作台开启，并避免电脑休眠。
