# 寫實鍬形蟲 Blender 模型

以參考圖（Dorcus 型雄鍬形蟲背面標本照＋側面照）為樣本，用 Python 程序化生成的 Blender 模型。

## 檔案

| 檔案 | 說明 |
|---|---|
| `stag_beetle.py` | 生成腳本（所有形狀、材質、燈光、相機都在這裡） |
| `stag_beetle.blend` | 生成好的 Blender 場景（Blender 5.x） |
| `renders/*.png` | 預覽渲染：俯視、側視、3/4 視角、頭部特寫、低角度 |

## 重新生成

```bash
blender --background --python stag_beetle.py -- --render
```

或使用 pip 版 `bpy`：

```bash
python stag_beetle.py --render --samples 64
```

選項：`--render` 輸出預覽圖、`--samples N` Cycles 取樣數、`--percent P` 解析度百分比、`--only Cam_Top,Cam_Side` 只渲染指定相機。

## 比例（依標本照實測）

單位：1 Blender unit = 1 cm，全長約 8.3 cm（大顎尖到翅鞘末端），頭朝 +Y。

- 長度：大顎 1.8｜頭 1.5｜前胸背板 1.43｜翅鞘 3.43
- 半寬：頭前角 1.87｜前胸 1.75｜翅鞘 1.42
- 側面輪廓：翅鞘＋腹部呈紡錘狀（上下皆有弧度）→ 中胸收窄成腰 → 前胸隆起 → 頭部抬最高

## 物件結構

`StagBeetle`（Empty）底下：Elytra、Pronotum、Head、Mesothorax、Ventral，以及左右成對的
Mandible、Eye、Antenna、Mouthparts、Leg_Fore / Leg_Mid / Leg_Hind（`.R` / `.L`）。
材質皆為 Principled BSDF（幾丁質用 coat 光澤層＋刻點／細紋 bump），以 Cycles 渲染效果最佳。
