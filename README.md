# 水源助手（关注增强版）

在上海交通大学水源社区关注用户，收到新话题和回复提醒，点击提醒即可跳到对应楼层。这个版本基于 [水源助手](https://greasyfork.org/scripts/429382) 修改，也保留了点赞人列表、快捷表情、用户资料卡和楼主标记等功能。

**[安装关注增强版](https://raw.githubusercontent.com/lacayqwq/shuiyuan-assistant/main/shuiyuan-assistant.user.js)** · [查看源码](shuiyuan-assistant.user.js) · [反馈问题](https://github.com/lacayqwq/shuiyuan-assistant/issues)

## 安装

1. 在浏览器里安装 [Tampermonkey](https://www.tampermonkey.net/)。如果已经安装其他版本的水源助手，请先在扩展面板中停用旧版，避免两个脚本同时运行。
2. 点击上方安装链接，在 Tampermonkey 中确认安装。这个版本从本仓库的 `main` 分支检查更新。
3. 登录[水源社区](https://shuiyuan.sjtu.edu.cn/)，刷新页面。顶栏的铃铛会打开「关注动态」。

## 使用关注面板

| 想做什么 | 在哪里操作 |
| --- | --- |
| 关注一个人 | 点击头像，在资料卡或用户主页点「关注」 |
| 看新发言 | 打开铃铛，点击通知跳转到帖子。点刷新图标可以立即检查 |
| 查看点赞记录 | 点用户名旁的「给出的赞」，打开水源的点赞记录页。能否查看取决于站点权限 |
| 停止提醒 | 点用户名旁的「取消关注」。已收到的通知仍保留，可单独清空 |
| 调整设置 | 点面板的齿轮，编辑名单、检查间隔、网页浮窗或桌面通知。桌面通知需浏览器授权 |

## 提醒范围和数据存储

- 通过「关注」按钮添加用户后，只提醒关注之后的新发言。手动导入的名单以首次成功检查时的发言为起点。
- 打开水源页面时，默认每 60 秒检查一次。多个标签页协调检查，同一轮按用户依次查询。个人动态不可用或为空时，脚本会尝试站内搜索，只能获取当前账号可见的结果。搜索收录可能延迟。
- 关闭所有水源页面后检查暂停。重新打开时会从最新一页结果中补查，间隔较长或发言密集时可能漏掉部分回复。
- 关注名单、设置和最近 60 条通知保存在当前浏览器的水源站点本地存储中。同一浏览器配置下切换水源账号会共享这些记录，清除站点数据会移除记录。

## 本地测试

脚本是单个 JavaScript 文件，可直接安装。运行回归测试需要 Node.js、已安装的 Microsoft Edge 和 Playwright Core。在仓库根目录执行以下命令。

```sh
node --check shuiyuan-assistant.user.js
npm install --no-save --package-lock=false playwright-core@1.61.1
node tests/check.cjs
```

测试使用模拟论坛页面和独立浏览器上下文，覆盖关注、取消关注、去重、多标签页、重新打开页面后的补查及界面兼容性。已安装 Chrome 时，也可以用 `BROWSER_CHANNEL=chrome node tests/check.cjs` 运行。

## 来源与许可

原作者为 bluecat、CCCC_David、pangbo。lacayqwq 在此基础上维护关注增强版，主要改动包括关注动态面板、通知与补查、Discourse 页面兼容性和交互修复。

脚本沿用 [GPL-3.0-only](LICENSE)。内嵌图标来自 Fonticons, Inc. 的 [Font Awesome Free 6.4.0](https://fontawesome.com/license/free)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权，图标的 CSS 类名已适配水源界面。
