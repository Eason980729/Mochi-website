---
title: 指令導覽與權限
description: 按功能查閱 Mochi 指令，理解參數填寫方式與成員、管理者及客服角色的權限。
---

從下方選擇功能，查閱完整指令。指令較多時，可用分組快速索引查找；指令較少時，可直接從右側目錄跳至指令。

## 依功能查找

<span id="歡迎訊息"></span>
<span id="反應身分組"></span>
<span id="ai-聊天"></span>
<span id="音樂播放"></span>
<span id="客服單系統"></span>

- [歡迎訊息](/docs/commands/welcome)：發送頻道與自訂內容。
- [反應身分組](/docs/commands/reaction-roles)：面板、Emoji 綁定與設定移除。
- [AI 聊天](/docs/commands/ai)：對話、個人記憶、模型、自然對話與共享記憶。
- [音樂播放器](/docs/commands/music)：播放、佇列、模式與固定面板。
- [客服單系統](/docs/commands/tickets)：面板、表單、客服角色、關閉及紀錄存取。
- [抽獎系統](/docs/commands/giveaway)：建立抽獎、號碼牌、開獎、重抽及查詢。
- [Valorant 商店](/docs/commands/valorant)：每日商店、夜市與 Riot 帳號管理。

### 三角洲行動

<span id="三角洲每日密碼"></span>
<span id="特勤處製造"></span>

- [三角洲每日密碼](/docs/commands/delta-password)：每日發送位置。
- [特勤處製造](/docs/commands/manufacture)：推薦設定、更新與停用。

需要完整操作流程時，從[功能總覽](/docs/features)前往指南。

## 管理者權限

標示「管理者」的指令允許下列其中一種身分使用：

1. 具有 Discord **Administrator** 權限的伺服器成員。
2. 持有 **Mochi 已授權管理角色**的伺服器成員。

角色名稱叫「管理員」，或只有管理訊息等其他權限，不會自動符合這項檢查。使用者有操作權限，也不代表 Mochi 已具備在目標頻道發送、管理角色或建立頻道的權限。

客服單另有角色規則：開單者可以用關閉按鈕，但 `/ticket-v2 close` 需要管理者或該類客服角色；取得 CSV 則需要管理者。詳細條件見[客服單指令參考](/docs/commands/tickets)。

## 如何填寫指令

在 Discord 輸入指令名稱並從選單選擇 Mochi 的指令，接著填寫顯示的欄位。必填與選填欄位列在各指令的參數表；無參數的指令可直接送出。

頻道、角色與成員欄位，從 Discord 清單選取實際對象；訊息 ID、記憶 ID 與案件編號，則使用面板回覆或案件內取得的值。不要以頻道 ID 代替訊息 ID，或以部分 ID 代替完整記憶 ID。

<span id="對話範例"></span>
<span id="播放範例"></span>

例如，選擇 `/music play` 後在 `query` 填「鋼琴音樂」；循環則選 `/music loop`，在 `mode` 的固定選項中選擇。這兩種參數的填寫方式不同。

## 面板與按鈕

反應身分組、客服開單與關閉、音樂面板及製造詳情都提供 Discord 介面操作。功能指南會說明按鈕位置與操作結果；按鈕功能不一定有對應的 Slash Command。

## 找不到指令？

- 先在伺服器內選擇 Mochi 的指令，而非在私訊中查找。
- 若指令未出現在選單，不能只依文件推定你或該伺服器已能使用；也不要改輸入猜測的子指令。
- 指令出現但回覆權限不足，檢查上方的身分條件。
- 設定後沒有預期結果，依該功能指南檢查目標頻道、角色階級或面板狀態。

[回到快速入門](/docs) · [功能可用範圍](/docs/features#功能可用範圍)
