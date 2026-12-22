<div align="center">

# 一個人的照相館

一個人也能拍證件照。它看著你，出聲教你調整，站好了就自動拍。

[![test](https://github.com/cades/id-photo-booth/actions/workflows/test.yml/badge.svg)](https://github.com/cades/id-photo-booth/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-a63a24)](LICENSE)
![照片不上傳](https://img.shields.io/badge/照片-不上傳-28734a)

<img src="docs/demo.svg" width="640" alt="示範：依序提醒右肩放低、下巴收一點、眼睛也要笑，全部做到後拍照">

*A voice-coached ID photo booth that runs entirely in your browser. The interface is in Traditional Chinese.*

</div>

## 它會做什麼

| | |
|---|---|
| **教姿勢** | 距離、肩膀高低、歪頭、轉頭、下巴。一次只講一件事。 |
| **看光線和背景** | 臉太暗、一邊暗、牆不夠乾淨，都會說。 |
| **顧服裝儀容** | 開拍前提醒整理頭髮和領子；瀏海蓋住眉毛、衣服跟牆太像會抓出來。 |
| **帶你笑** | 先放鬆、再想像，不倒數，趁你真的在笑時連拍。只有嘴巴笑會退件。 |
| **裁切** | 2 吋（3.5 × 4.5 公分），一般或護照比例；另可排成 4×6 吋一張 8 格。 |
| **調白背景** | 米色的牆變白，臉稍微調亮。五官和皮膚不動。 |

## 兩種模式

| 模式 | 適合 | 怎麼拍 |
|---|---|---|
| 一般模式 | 護照、正式證件 | 表情自然就好，站好就倒數 |
| 要求笑容 | 履歷、員工證 | 一步一步帶你笑，笑得自然才收 |

笑容是跟**你自己放鬆的臉**比，所以天生嘴角一高一低不會被扣分。

## 在自己的電腦跑

需要 Node.js 22 以上。

```sh
git clone https://github.com/cades/id-photo-booth.git
cd id-photo-booth
npm install   # 會順便下載辨識模型，約 30 MB
npm run dev
```

用 Mac 時，可以拿 iPhone 當鏡頭（接續互通相機），畫質通常比內建的好。

## 照片去了哪裡

哪裡都沒去。辨識、裁切、調色都在你的瀏覽器裡做。

辨識用的 MediaPipe 套件原本會把使用統計傳給 Google，這裡用瀏覽器的 [Content-Security-Policy](index.html) 擋掉了。語音也只用裝置裡的聲音，不用會連網的雲端語音。

## 限制

- 護照照片能不能用，由承辦單位決定。[外交部](https://www.boca.gov.tw/cp-16-4123-c2932-1.html)提醒手機自拍容易變形，也不接受合成照片，所以選「護照」時不能調白背景。
- 尺寸只有台灣的 2 吋規格。
- 用 Chrome 和 Safari 的核心測過完整流程；Firefox 和實體手機還沒測。
- 語音用的是你裝置裡的中文聲音，每台聽起來不同；沒有的話請看畫面大字。
- 領子歪、頭髮翹、衣服皺，鏡頭判斷不準，只會提醒。
- 姿勢標準太嚴或太鬆，可以改 [`src/checks.ts`](src/checks.ts)；笑容在 [`src/smile.ts`](src/smile.ts)。

## 授權

程式碼是 [MIT](LICENSE)。[MediaPipe](https://github.com/google-ai-edge/mediapipe) 套件和模型是 Google 的，採 Apache 2.0；它們不在這個 repo 裡，安裝時才下載。
