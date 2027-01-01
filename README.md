# OpenVehicle

**[繁體中文](README.md) | [English](README.en.md)**

OpenVehicle — 法典的參考軌道：人人可用、可引用的事實及 fact-check。

網站：https://openvehicle.dawnstudio.app/ · 創立 brief：[docs/FOUNDING-BRIEF.md](docs/FOUNDING-BRIEF.md)

## 檔案
- `index.html` — 頁面（EN / 繁中）：reference 卡及全部 reference 的列表（兩者都是自動產生的區塊）。
- `vehicle.js` — 核心：讀取 canon 各節、驗證 ref、將 canon 改動套用為更正、建立引用 URL、對照 live canon 頁面檢查 ref，以及 claim 檢查（`claimCheck`：claim → 相符的 ref 及相符的字詞，或未有收錄 + ingest seed）。沒有 dependency。
- `.github/ISSUE_TEMPLATE/ingest-seed.yml` — 提交「未有收錄」seed 所用的 issue 表格（由訪客以自己的帳戶提交）。
- `answer.js` — API / MCP 核心：claim → `{state, hits, near, seed}`，ref id → reference + live 檢查；建基於 `vehicle.js` 的 `claimCheck` / `liveCheck`（沒有第二個 matcher）。亦負責 HTTP + MCP（JSON-RPC）處理。
- `functions/api/check.js`、`functions/api/ref.js`、`functions/mcp.js` — Cloudflare Pages Functions，都是 `answer.js` 的薄 wrapper：`GET /api/check?claim=`、`GET /api/ref?id=`，以及位於 `/mcp` 的 remote MCP（2026-07-28，以及舊至 2024-11-05 的 `initialize` 版本）。
- `functions/_middleware.js` → `ratelimit.js` — 每個 Pages Function 都有的 rate limit：每個 client IP 每分鐘 60 個 request，第 61 個回應 429（JSON body、`Retry-After`）。共兩層：每個 isolate 的 in-memory 計數 + 每個 Cloudflare colo 的 Cache API 計數，後者由各 isolate 共用。移植自 OpenCanon `surfaces/ratelimit.js`。
- Registry 狀態行（STATUS 卡）：OpenVehicle 在 Dawn 產品 registry 內的自身條目，經共用的 OpenCanon client 即時讀取（`import('https://opencanon.dawnstudio.app/v1/canon.mjs')`、`read('registry')` + `product()`）；此 repo 不存放該 client 的副本。連不上時會如實顯示並提供重試，絕不顯示過時狀態。
- `llms.txt` — AI 如何使用 OpenVehicle（API、MCP、資料）及其姊妹項目 DawnSci（數字）。
- `smoke.js` — `node smoke.js <base-url> [sha]`：對已 deploy 的 API + MCP 做 live smoke（CI 在每次 push 後執行，對象是該次 push 的 preview 或 production）。
- `smoke-mcp.mjs` — `node smoke-mcp.mjs <base-url> [sha]`：以兩個官方 SDK client 檢查已 deploy 的 MCP server；安裝指令見檔案開首。
- `build-refs.js` — generator：`node build-refs.js` 讀取 https://dawnstudio.app/canon，寫出 `refs.json` + 頁面的自動產生區塊；`--check` 只作報告；`--canon <file>` 讀取已儲存的頁面。
- `sections.json` — OpenVehicle 為每個 canon 標題自訂的命名：ref id、英文標題、英文釋義（附所譯文字的 fingerprint）。絕不存放 canon 的值。
- `refs.json` — reference registry（亦是位於 `/refs.json` 的 machine-readable API）。
- `scripts/build-icons.js` — 繪製可安裝 app 的 icon（一般 + maskable）；`test-icons.js` 檢查已 commit 的 pixel：底色鋪滿至邊緣，標誌在圓形裁切範圍之內。
- `test.js` — `node test.js`（CI 在每次 push 時執行）。`OFFLINE=1 node test.js` 略過 live canon 檢查。
- CI 每日更新：對照 live canon 執行 generator，再執行全部測試，並 commit 所有已記錄的更正。

## 測試所執行的規則
- 每個 ref 都有：`dawn.<area>.<name>` id、truth label、一字不改的值、canon 來源 + 節、可回到同一 canon 頁面的連結、擷取日期、更正列表。
- 公開 canon 頁面每節對應一個 ref，由該頁面產生；新的一節如果在 `sections.json` 內沒有 id，build 便會 fail（由人命名）。
- 值必須與今日的 live canon 頁面相符。當 canon 改動文字，generator 會在 `corrections` 記錄 `{date, kind, old, note}`，並引用新文字；在更新執行之前，頁面會即時顯示 canon 的新文字及待處理的更正 — 以 canon 為準。
- 從 canon 移除的節會保留為 `withdrawn`，令引用仍可 resolve。
- 釋義只在它所譯的正是所引文字時才會提供。
- 頁面上自動產生的卡片及列表與 `refs.json` 相符（沒有 drift），而 STATUS 說的是實話（其數目 == 有效 ref 的數目）。

- Claim 檢查：ref 要有 ≥ 2 個共同的有意義字詞（≥ 30 % 的 claim 權重）或 ≥ 4 個才算相符；只有一個共同字詞就是未有收錄，絕不猜測（fixture claim：命中 / 差一點 / 不相符）。每個有效 ref 都可以用它自己的開首文字找到。

引用事實：`https://openvehicle.dawnstudio.app/?ref=dawn.canon.gate-ratchet`
檢查 claim：`https://openvehicle.dawnstudio.app/?claim=學校係完全免費`
供 AI 使用：`GET https://openvehicle.dawnstudio.app/api/check?claim=…` · `GET /api/ref?id=…` · MCP `https://openvehicle.dawnstudio.app/mcp` · [llms.txt](https://openvehicle.dawnstudio.app/llms.txt)
