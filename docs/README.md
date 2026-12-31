# 蛹蛹甲蟲對決（PUPAE POP 蛹蛹冰棒社）

吃完冰、掃小卡上的 QR Code，就能進來玩的手機網頁遊戲。Q 版的幼蟲、前蛹、蛹會進化成寫實的 3D 甲蟲，組隊保護樹液。

## 怎麼放上網

整個 `docs` 資料夾就是網站，不用編譯，放到任何網頁空間都能用。本機試玩：在這個資料夾執行 `python3 -m http.server`，再用瀏覽器開 `http://localhost:8000`（直接點兩下 `index.html` 會打不開）。

## 四張小卡的網址

| 小卡 | 網址結尾 |
| --- | --- |
| 大口吃幼蟲 | `#larva` |
| 沉穩前蛹 | `#prepupa` |
| 變身蛹 | `#pupa` |
| 羽化成蟲 | `#adult` |

正式上線前，把 `data.js` 第一行的 `DEMO` 改成 `false`，首頁就不會出現「點卡片代替掃描」。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `data.js` | 所有文字、數值、題目。改內容先看這裡 |
| `game.js`、`style.css` | 遊戲流程與介面 |
| `sound.js` | 音效、環境音、音樂，全部由程式合成，沒有錄音檔 |
| `stage.js` | 鏡頭、光線、畫面更新、依手機速度自動調整畫質 |
| `forest.js`、`cave.js` | 兩個場景：森林倒木、土裡的蛹室 |
| `post.js`、`env.js` | 景深、光暈、調色，以及森林環境光 |
| `fx.js` | 火花、木屑、塵土等特效 |
| `beetles.js`、`brood.js`、`foes.js`、`tools.js` | 四隻主角、幼蟲與蛹、四種對手的 3D 模型，和共用的造型工具 |

進度存在玩家自己的手機瀏覽器裡，不會上傳任何資料。

## 素材來源

- 樹皮（bark_brown_02）、泥土（forrest_ground_03）與森林環境光（forest_slope）：[Poly Haven](https://polyhaven.com)，CC0，可自由商用
- 3D 引擎 three.js：MIT 授權，見 `vendor/`
- 甲蟲、對手、葉子、苔蘚、小菇、樹液、音效：本專案自行製作
