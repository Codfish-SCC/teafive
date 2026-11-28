茶楼五戏(大创项目演示产品)
========================================

《传统茶楼戏曲消费的空间体验与文化传承研究》配套演示:扫码进入网页,
一张总入口,五款"茶楼戏曲"主题小游戏,全部零服务器联机(房主浏览器即裁判,
公共消息服务器 EMQX 中转),无需账号与费用。

【入口与游戏】
打开 index.html 即"五戏连台"总入口:

1. 茶楼飞花令(feiling.html · 联机 3-11 人)
   出题人广播"上句",茶客文字抢答"下句"。题库 50 道《牡丹亭》《帝女花》
   等戏曲诗词,每轮随机洗牌。答对 +1 分,答错给私人提示不扣分。
   头衔:0-50 书童 · 51-100 票友 · 100+ 名票。支持自动出题。

2. 茶楼奇遇记(qiyu.html · 联机 2-6 人)
   掷骰子沿 36 格茶楼地图前进:戏台格答戏曲选择题 +10 曲豆,后厨格
   抽特调茶饮 +5,掌柜格交租 −5,茶点格 +3。先到 VIP 包厢或先攒满
   100 曲豆者胜。

3. 看图猜戏(emoji.html · 联机 3-11 人)
   出题人广播一串 Emoji(如 🦋👫🎻),四选一抢答,每题只能点一次,
   第一个点对者 +10 分。20 组表情包随机出。

4. 梨园谁是卧底(wodi.html · 联机 4-6 人)
   多数人拿"盖碗茶",1 个卧底拿"紫砂壶"。轮流一句话描述(不能提题词),
   集体投票抓卧底:卧底被抓平民 +2;抓错继续,卧底潜伏到最后 +3。

5. 脸谱连连看(llk.html · 单机)
   12 种 Q 版脸谱 48 张,两两消除(最多拐两个弯,可绕外圈)。计分
   结束后把分数挂上"本店高分排行榜"(存于公共消息服务器的保留消息,
   所有玩家共享)。

【文件】
index.html          总入口(五戏连台)
common.css          共享新中式水墨样式
ui_common.js        联机游戏共享 UI(进房/房间/消息分发)
net.js              通用联机层:开房/加房/广播,可插拔游戏引擎
mqtt_browser.js     自研 MQTT 3.1.1 客户端(零第三方依赖)
mqtt_mini.js        仅 Node 测试用的小型 MQTT 客户端
feiling.html / feiling_engine.js / feiling_ui.js   飞花令(50 题随机)
qiyu.html / qiyu_engine.js / qiyu_ui.js            茶楼奇遇记
emoji.html / emoji_engine.js / emoji_ui.js         看图猜戏
wodi.html / wodi_engine.js / wodi_ui.js            谁是卧底
llk.html / llk_engine.js / llk.js                  脸谱连连看
test_engines.js     五引擎单元测试(离线)
test_e2e_feiling.js 飞花令完整联机端到端(需联网)
test_ui_smoke.js    五个游戏 UI 冒烟测试(离线)
test_browser_client.js 浏览器版客户端联机回归(需联网)

【本地测试】
- 双击 index.html 进入总入口,选游戏开玩(file:// 打开也能联机)
- node test_engines.js(离线)· node test_ui_smoke.js(离线)
- node test_e2e_feiling.js(需联网,约 1 分钟)
- node test_browser_client.js(需联网)

【改题库】
- 飞花令:编辑 feiling_engine.js 顶部 QUESTION_BANK(50 题),
  格式 { id, q:"上句", a:["下句"], source:"出处", hint:"提示" }
- 看图猜戏:编辑 emoji_engine.js 顶部 EMOJI_BANK
- 茶楼奇遇记:编辑 qiyu_engine.js 顶部 QUIZ_BANK / TEA_CARDS
- 谁是卧底:编辑 wodi_engine.js 顶部 WORD_PAIRS
改完记得把对应 html 里脚本的 ?v=N 版本号 +1,强制浏览器刷新缓存。

【注意】
- 文字里需要引号时请用「」,不要用英文直引号(会报语法错误)
- 房主页面保持开启(房主关页 = 房间消失)
