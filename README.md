# Echo Crossing

An original browser puzzle. Record steps in the upper echo layer, then walk the same numberless beats in the live layer beside the sealed path. Both actors must stand on their assigned plate together to open the live gate for the next move. An echo holds its final square while you continue. Live movement into a closed door consumes a beat. Undo rewinds the current run and keeps the sealed recording. Refresh restores play from saved commands.

Run `python3 -m http.server 21389 --bind 127.0.0.1` here and open `http://127.0.0.1:21389/`. Run `node --test --test-reporter=tap` to check rules and persistence (45 tests across `test/crossing.test.mjs` and `test/bookmarks.test.mjs`). There are no runtime packages or imported assets.

## 教学书签与双练习对照（Bookmarks）

正式演示里可以把任意一拍记成**书签**（输入名称后点「在当前正式拍记书签」，或回车）。每张书签保存：绑定的封存录影、原局拍号、该书签自己的原局历史、当时的棋盘帧，以及一条**独立的练习按键历史**。书签架与正式局分别存在 `echo-crossing/bookmarks-1` 与 `echo-crossing/game-1` 两个本地键里。

- 点卡片「打开练习」即从书签那一拍继续；方向键（或方向键 / WASD / 空格等待）只推进当前练习，**不会推进正式演示**。
- 两个练习分开保留：来回切换各自停在原位，刷新后按各自实际拍与按键恢复，重开页面会回到上次所在的练习标签。
- 被关闭的门挡住的按键照样算一个练习步；通关后方向键停用，不再接受拍后按键。
- 每条练习台账同时给出**练习第几步**与**原局拍号**，并标注每拍谁离开/踩回踏板、哪一步撞门（`row-collision`）、哪一步真正进门（`row-entry`）、哪一步到出口（`row-win`）。
- 只有点「采用此练习 · 接回我自己的正式历史」时，练习命令才会拼到**该书签自己的原局前缀**之后重建正式局，并切回正式视图；原来的 `Undo beat 撤销` 随后按合并后的历史一步一步回走。两张练习本身仍保留。
- 重录新录影后，旧书签仍绑定并使用它自己的旧录影快照，可以继续查看（「查看旧局」：逐拍回放旧局、拍号 chips、事件流水）和练习；若当前正式录影与书签绑定的录影不是同一段，「采用」会被禁用并说明拍号/回声指令错位的原因，面板与旧局页都提供「查看旧局」和「继续新局」入口。

### 一键载入本课场景

点书签架右上角「载入本课场景：录影 东·东·东·西」会按教学简报重建：

- 录影（回声指令）：`E E E W`（东·东·东·西），回声路径 `[1,1]→[2,1]→[3,1]（回声踏板）→[4,1]→[3,1]`。
- 正式活人 `E E` 后在**原局第 2 拍**记「第一次同踩」（live `[3,2]`、echo `[3,1]`、门开）。
- 再走 `WAIT E`：第 3 拍回声按脚本东移离板、门关闭；第 4 拍活人东撞关闭的门（撞门，仍计拍），回声按脚本西移回板、双板同踩门再亮——在**原局第 4 拍**记「返回同踩」。两张书签画面坐标与门状态完全相同，但拍号不同。

从两张书签分别走同一串 `等、东、东、东、东`（`WAIT E E E E`）的已验证结果：

| 书签 | 练习步→原局拍 | 撞门 | 真正进门 | 通关 |
|---|---|---|---|---|
| 第一次同踩（原局第2拍） | 1→3 等（回声离板）；2→4 东（撞门，回声回板）；3→5 东（活人进门）；4→6；5→7 | 练习第 2 步 / 原局第 4 拍 | 练习第 3 步 / 原局第 5 拍 | 练习第 5 步 / 原局第 7 拍 |
| 返回同踩（原局第4拍） | 1→5 等（脚本已播完，回声持板）；2→6 东（直接进门）；3→7；4→8 到出口 | 练习内无撞门（书签由来的第 4 拍即撞门拍） | 练习第 2 步 / 原局第 6 拍 | 练习第 4 步 / 原局第 8 拍（第 5 个对比键无需再按） |

教学录像可用「原局拍号」列与旧局回放的拍号 chips 标时间；课堂上手速度对照可用「练习第几步」：从「返回同踩」上手第 2 步即进门、第 4 步赢；从「第一次同踩」则要先经历第 2 步撞门，第 3 步才进门、第 5 步赢。
