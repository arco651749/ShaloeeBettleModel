# 寫實鍬形蟲 Blender 模型

以參考圖（Dorcus 型雄鍬形蟲背面標本照＋側面照）為樣本，用 Python 程序化生成的 Blender 模型。

## 檔案

| 檔案 | 說明 |
|---|---|
| `stag_beetle.py` | 生成腳本（所有形狀、材質、燈光、相機都在這裡） |
| `stag_beetle.blend` | 生成好的 Blender 場景（Blender 5.x），站立姿勢 |
| `stag_beetle_mold.blend` | 開模版：同一隻鍬形蟲，六隻腳平貼地面展開（方便開模） |
| `renders/*.png` | 預覽渲染：俯視、側視、3/4 視角、頭部特寫、低角度、腹面（bottom） |

## 重新生成

```bash
blender --background --python stag_beetle.py -- --render
```

或使用 pip 版 `bpy`：

```bash
python stag_beetle.py --render --samples 64
```

每次執行都會產生兩個檔：站立姿勢 `stag_beetle.blend`，以及開模版 `stag_beetle_mold.blend`：六隻腳平貼在地面上——前腳沿著大顎下方往前伸、中腳呈三角形向外彎出再彎回身體下方、後腳從腿根往外再沿著身體側邊往後。加 `--pose standing` 或 `--pose mold` 只產生其中一個；`--render` 渲染的是最後產生的那個（預設為開模版）。腳的粗細：`LEG_THICK`、`TARSUS_THICK`、`CLAW_SCALE`。

選項：`--render` 輸出預覽圖、`--samples N` Cycles 取樣數、`--percent P` 解析度百分比、`--only Cam_Top,Cam_Side` 只渲染指定相機。

## 造型依據

- **身體外殼（翅鞘、前胸、頭）依 Tripo 3D 模型實測**：`reference/tripo_model.glb` 用 `tools/glb_profiles.py` 從上下打光線切出每 1 mm 的半寬、頂高、底高，對齊翅鞘尾端（y = −3.40）與頭前緣（y = +3.00）後，寫成 `el_*`、`pr_*`、`hd_*` 控制點。`renders/glb_overlay.png` 是紅線（GLB 輪廓）疊在模型上的比對圖。大顎、腳、觸角、眼睛刻意不照 GLB（保留大顎、粗腳、開模姿勢、雕塑風格眼睛）。

```bash
blender -b -P tools/glb_profiles.py -- sample   # 打光線取樣
python tools/glb_profiles.py profiles           # 印出各位置的 cm 剖面
```

- 俯視比例：依背面標本照實測（頭、前胸、翅鞘長寬比例）
- 整體造型：對照 3D 列印鍬形蟲模型照
  - 大顎：長而厚、向內彎成 C 形，內緣 4 顆大齒＋末端分叉
  - 頭部：低於前胸，頂面向前下斜，後緣藏在前胸前緣下；大顆圓眼
  - 前胸：厚板狀、頂面平、側緣銳利且側壁內斜（上緣外懸），是前半身最高點
  - 翅鞘：高聳圓頂；中胸收窄成腰
  - 站姿：身體抬高（`LIFT`），前足前伸、中足外張、後足後伸；腳粗、爪大

單位：1 Blender unit = 1 cm，頭朝 +Y，地面 Z = 0。

## 物件結構

`StagBeetle`（Empty）底下：Elytra、Pronotum、Head、Mesothorax、Ventral，以及左右成對的
Mandible、Eye、Antenna、Mouthparts、Leg_Fore / Leg_Mid / Leg_Hind（`.R` / `.L`）。
材質皆為 Principled BSDF（幾丁質用 coat 光澤層＋刻點／細紋 bump），以 Cycles 渲染效果最佳。
