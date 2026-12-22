<h1 align="center">一個人的照相館</h1>

<p align="center">
  <b>一個人也能拍證件照：它看著你，出聲教你調整，站好了就自動拍</b><br>
  打開瀏覽器就能用，照片不會上傳
</p>

<p align="center">
  <a href="https://id-photo-booth.hjkao.workers.dev"><img src="https://img.shields.io/badge/%E7%B6%B2%E7%AB%99-%E7%9B%B4%E6%8E%A5%E6%89%93%E9%96%8B-c2386b?style=for-the-badge&labelColor=12142b" alt="直接打開網站"></a>
  <img src="https://img.shields.io/badge/%E7%85%A7%E7%89%87-%E4%B8%8D%E4%B8%8A%E5%82%B3-2ec4b6?style=for-the-badge&labelColor=12142b" alt="照片不上傳">
  <a href="https://github.com/cades/id-photo-booth/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/cades/id-photo-booth/test.yml?branch=main&style=for-the-badge&label=%E6%B8%AC%E8%A9%A6&color=ff7a45&labelColor=12142b" alt="測試狀態"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/cades/id-photo-booth?style=for-the-badge&label=%E6%8E%88%E6%AC%8A&color=7a2e7e&labelColor=12142b" alt="授權"></a>
</p>

<p align="center">
  <img src="docs/demo.svg" alt="示範：依序提醒右肩放低、下巴收一點、眼睛也要笑，全部做到後拍照" width="774">
</p>

## 可以做什麼

| 特色 | 內容 |
| --- | --- |
| **教姿勢** | 距離、肩膀高低、歪頭、轉頭、下巴，一次只講一件事 |
| **帶你笑** | 先放鬆再想像，不倒數，趁你真的在笑時連拍。只有嘴巴笑會退件 |
| **看光線** | 臉太暗、一邊暗、牆不夠乾淨都會說 |
| **顧儀容** | 開拍前提醒整理頭髮和領子。瀏海蓋住眉毛、衣服跟牆太像會抓出來 |
| **裁成 2 吋** | 3.5 × 4.5 公分，一般或護照比例，也能排成一張 4×6 吋 8 格 |
| **調白背景** | 米色的牆變白，臉稍微調亮，五官和皮膚不動 |

## 怎麼用

打開 **[id-photo-booth.hjkao.workers.dev](https://id-photo-booth.hjkao.workers.dev)**，允許使用鏡頭，照著聲音做。第一次要下載約 33 MB 的辨識模型。

| 模式 | 適合 | 怎麼拍 |
| --- | --- | --- |
| **一般模式** | 護照、正式證件 | 表情自然就好，站好就倒數 |
| **要求笑容** | 履歷、員工證 | 一步一步帶你笑，笑得自然才收 |

- 站在白牆前，離牆一步。鏡頭跟眼睛一樣高，離你約 1.5 公尺。
- 用 Mac 時可以拿 iPhone 當鏡頭（接續互通相機），畫質通常比內建的好。
- 某一項一直過不了，點它就能略過。

笑容是跟你自己放鬆的臉比，所以天生嘴角一高一低不會被扣分。

## 照片去了哪裡

**哪裡都沒去。** 辨識、裁切、調色都在你的瀏覽器裡做。

辨識用的 MediaPipe 套件原本會把使用統計傳給 Google，這裡用瀏覽器的 [Content-Security-Policy](index.html) 擋掉了。語音也只用裝置裡的聲音，不用會連網的雲端語音。

## 限制

- 護照照片能不能用，由承辦單位決定。[外交部](https://www.boca.gov.tw/cp-16-4123-c2932-1.html)提醒手機自拍容易變形，也不接受合成照片，所以選「護照」時不能調白背景。
- 尺寸只有台灣的 2 吋規格，介面只有繁體中文。
- 每台裝置的中文聲音不同。沒有中文聲音的話，看畫面上的大字。
- 領子歪、頭髮翹、衣服皺，鏡頭判斷不準，只會提醒。
- 用 Chrome 和 Safari 的核心測過完整流程，Firefox 和實體手機還沒測。

## 開發

需要 Node.js 22 以上。

```sh
npm install      # 會順便下載辨識模型
npm run dev
npm test
npm run deploy   # 部署到自己的 Cloudflare 帳號
```

| 想改什麼 | 在哪裡 |
| --- | --- |
| 姿勢標準太嚴或太鬆 | [`src/checks.ts`](src/checks.ts) |
| 怎樣算笑得自然 | [`src/smile.ts`](src/smile.ts) |
| 引導笑容的台詞 | [`src/smile-session.ts`](src/smile-session.ts) |
| 調白背景 | [`src/retouch.ts`](src/retouch.ts) |

## 授權

- **程式碼**：[MIT 授權](LICENSE)。
- **辨識套件和模型**：Google 的 [MediaPipe](https://github.com/google-ai-edge/mediapipe)，Apache 2.0 授權。不在這個 repo 裡，安裝時才下載。
