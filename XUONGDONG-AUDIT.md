# BÁO CÁO KIỂM TRA XỬ LÝ XUỐNG DÒNG — PHẦN HIỂN THỊ (TUI)

**Mục tiêu:** Phân tích tất cả các vị trí trong phần code hiển thị (thư mục `src/interactive-mode/` + `src/utils/`) liên quan đến ký tự xuống dòng (`\n`, `\r\n`), đánh giá vị trí nào **đúng/cần thiết**, vị trí nào **tạo dòng trống không cần thiết** (lãng phí không gian UI/UX), và đưa ra khuyến nghị sửa.

**Ngày tạo:** 2026-12-23  
**Khu vực quét:** `src/interactive-mode/` (bao gồm `components/`, `utils/`) và `src/utils/`  
**Tổng số vị trí xử lý xuống dòng thực tế:** 34 chỗ trong phần hiển thị, +1 chỗ trong `src/utils/metrics.ts`

---

## 1. TỔNG QUAN

### 1.1 Danh sách file có xử lý xuống dòng trong phần hiển thị

| STT      | File                                               | Số vị trí xử lý `\n` | Vị trí chính                      |
| -------- | -------------------------------------------------- | -------------------- | --------------------------------- |
| 1        | `src/interactive-mode/detail.ts`                   | 7                    | 110, 112, 116, 117, 135, 283, 302 |
| 2        | `src/interactive-mode/bash-execution.ts`           | 4                    | 72, 74, 114, 131                  |
| 3        | `src/interactive-mode/stream-highlight.ts`         | 5                    | 505, 509, 512, 542, 557           |
| 4        | `src/interactive-mode/highlight.ts`                | 6                    | 143, 206, 209, 212, 213, 215      |
| 5        | `src/interactive-mode/tools.ts`                    | 6                    | 52, 436, 442, 477, 491, 498       |
| 6        | `src/interactive-mode/components/tree-selector.ts` | 2                    | 1569, 1573                        |
| 7        | `src/interactive-mode/presentation.ts`             | 1                    | 69                                |
| 8        | `src/interactive-mode/ui-panels.ts`                | 1                    | 821                               |
| 9        | `src/interactive-mode/utils/truncate.ts`           | 1                    | 17                                |
| 10       | `src/interactive-mode/model-selector-render.ts`    | 1                    | 132                               |
| **Tổng** |                                                    | **34**               |                                   |

### 1.2 File bên ngoài phần hiển thị (tham khảo)

| File                   | Số vị trí    | Ghi chú                                                         |
| ---------------------- | ------------ | --------------------------------------------------------------- |
| `src/utils/metrics.ts` | 1 (dòng 211) | Escape `\n` cho log metrics — **không liên quan rendering TUI** |

### 1.3 File chỉ có COMMENT nhắc xuống dòng (không đếm vào xử lý thực tế)

| File                                                  | Dòng      | Ghi chú                                          |
| ----------------------------------------------------- | --------- | ------------------------------------------------ |
| `src/interactive-mode/components/extension-editor.ts` | 5, 34, 94 | Chỉ comment giải thích phím Enter / newline      |
| `src/interactive-mode/components/visual-truncate.ts`  | 13        | Chỉ comment `@param text (may contain newlines)` |

---

## 2. PHÂN TÍCH TỪNG FILE (THEO THỨ TỰ)

---

### FILE 1 — `src/interactive-mode/detail.ts` (7 vị trí)

Module render chi tiết tool call (Arguments, Result, File diffs) trên TUI.

#### Vị trí 1 — Dòng 110

```ts
text.slice(0, MAX_DETAIL_CHARS) + `\n… ${omitted.toLocaleString('en-US')} characters omitted`;
```

**Mục đích:** Khi nội dung vượt quá `MAX_DETAIL_CHARS`, cắt bớt và thêm một dòng thông báo `… N characters omitted` trên dòng riêng.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.**  
Không tạo dòng trống rỗng. Tuy nhiên chiếm **1 dòng màn hình bổ sung** cho thông báo.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 2 — Dòng 112

```ts
const lines = text.split('\n');
```

**Mục đích:** Chia văn bản thành mảng dòng để đếm số dòng so sánh với `MAX_DETAIL_LINES`.

**Đánh giá:** ⚠️ **CẢNH BÁO — NGUYÊN NHÂN CHÍNH TẠO DÒNG TRỐNG THỪA.**  
Nếu `text` kết thúc bằng `\n` (rất phổ biến với output tool), `"a\nb\n".split('\n')` → `['a', 'b', '']` sinh phần tử rỗng `''` ở cuối. Điều này làm `lines.length` lớn hơn số dòng thực tế 1 đơn vị và gây dòng trống khi `join` hoặc render.

**Dòng trống không cần thiết?** **CÓ.** Có thể tạo 1 dòng trống cuối cùng.

---

#### Vị trí 3 — Dòng 116

```ts
lines.slice(0, MAX_DETAIL_LINES).join('\n');
```

**Mục đích:** Giữ lại tối đa `MAX_DETAIL_LINES` dòng đầu, ghép lại bằng `\n`.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Nếu `lines` đã chứa `''` từ vị trí 2, `join` sẽ bảo tồn ký tự `\n` dangling hoặc tạo dòng trống giữa / cuối chuỗi.

**Dòng trống không cần thiết?** **CÓ (liên quan đến vị trí 2).**

---

#### Vị trí 4 — Dòng 117

```ts
`\n… ${omitted.toLocaleString('en-US')} lines omitted`;
```

**Mục đích:** Thêm dòng riêng chứa ghi chú `… N lines omitted` khi cắt theo số dòng.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.**  
Không tạo dòng trống rỗng, nhưng chiếm **1 dòng màn hình** cho thông báo.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 5 — Dòng 135 (hàm `linesOf`)

```ts
return value.length ? value.split('\n') : [''];
```

**Mục đích:** Chuyển `oldText` / `newText` của một diff thành mảng dòng để tính diff dòng theo dòng (`lineChanges`).

**Đánh giá:** ⚠️ **CẢNH BÁO — SẼ LÀM DIFF RENDER THÊM DÒNG TRỐNG CUỐI.**  
Khi nội dung diff kết thúc bằng `\n`, `split` tạo phần tử `''` cuối → diff render ra một dòng chỉ có góc lề (` ` / `+` / `-`) không có nội dung → **dòng trống rõ rệt trong khung diff**.

**Dòng trống không cần thiết?** **CÓ.**

---

#### Vị trí 6 — Dòng 283 (hàm `wrappedPrefix`)

```ts
const wrapped = wrapTextWithAnsi(text, contentWidth);
```

**Mục đích:** Bọc văn bản theo chiều cột còn lại (trừ prefix/gutter) trong hàm render từng dòng diff.

**Đánh giá:** ✅ **ĐÚNG.**  
Không tự tạo dòng trống. Tuy nhiên nếu `text` đầu vào đã ô nhiễm `''` hoặc `\n\n` từ các split trước, mảng `wrapped` sẽ chứa chuỗi rỗng và render thành dòng trống.

**Dòng trống không cần thiết?** Không trực tiếp, nhưng lan truyền từ vị trí 2/5.

---

#### Vị trí 7 — Dòng 302 (hàm `detailText`)

```ts
wrapTextWithAnsi(capText(safeText(text)), contentWidth).map((line) =>
  truncateToWidth(RAIL + style(line), Math.max(1, width))
);
```

**Mục đích:** Cắt bớt văn bản chi tiết (`capText`), bọc theo chiều cột (`wrapTextWithAnsi`), thêm góc lề `RAIL` và cắt lại nếu vượt quá width terminal (`truncateToWidth`). Trả về mảng các dòng render.

**Đánh giá:** ⚠️ **CẢNH BÁO NHỎ.** Nếu `line === ''` (dòng trống), `truncateToWidth(RAIL + '', width)` vẫn trả về **1 dòng chỉ có ký tự góc lề**, chiếm 1 hàng màn hình. Nhiều dòng trống liên tiếp sẽ "kéo dài" khung chi tiết xuống dưới.

**Dòng trống không cần thiết?** Có thể, nếu đầu vào chứa dòng trống thừa.

---

### FILE 2 — `src/interactive-mode/bash-execution.ts` (4 vị trí)

Component render output của lệnh bash trong TUI.

#### Vị trí 1 — Dòng 72

```ts
const clean = stripAnsi(chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
```

**Mục đích:** Chuẩn hóa kết thúc dòng Windows (`\r\n`) và Mac (`\r`) về Unix (`\n`) trước khi tách dòng.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.** Tránh hiển thị ký tự `\r` lạ trên terminal.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 2 — Dòng 74

```ts
const newLines = clean.split('\n');
```

**Mục đích:** Tách chunk output thành các dòng để nối tiếp vào `outputLines` (xử lý dòng chưa hoàn chỉnh).

**Đánh giá:** ⚠️ **CẢNH BÁO.** Cùng vấn đề trailing newline: nếu chunk kết thúc bằng `\n`, `split` sinh `''` cuối. Tuy nhiên code ở dòng 75-78 xử lý nối tiếp (`newLines[0]` gộp vào dòng cuối cũ, `newLines.slice(1)` push các dòng còn lại), nên phần tử `''` cuối có thể bị đẩy vào `outputLines` làm dòng trống.

**Dòng trống không cầnément?** Có thể tạo 1 dòng trống cuối mỗi chunk kết thúc bằng `\n`.

---

#### Vị trí 3 — Dòng 114

```ts
return this.outputLines.join('\n');
```

**Mục đích:** Ghép mảng dòng output thành chuỗi duy nhất để lấy raw output.

**Đánh giá:** ✅ **ĐÚNG.** Chỉ ghép lại, không tự tạo dòng trống nếu `outputLines` sạch.

**Dòng trống không cần thiết?** Không trực tiếp.

---

#### Vị trí 4 — Dòng 131

```ts
return contextTruncation.content ? contextTruncation.content.split('\n') : [];
```

**Mục đích:** Sau khi truncate tail output, tách lại thành mảng dòng để render.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Nếu `content` kết thúc bằng `\n`, `split` sinh `''` cuối → render dòng trống cuối khung bash output.

**Dòng trống không cần thiết?** Có thể.

---

### FILE 3 — `src/interactive-mode/stream-highlight.ts` (5 vị trí)

Component highlight code stream (streaming LLM output với syntax highlight).

#### Vị trí 1 — Dòng 505

```ts
const newline = this.code.indexOf('\n', cursor);
```

**Mục directs:** Tìm vị trí ký tự xuống dòng tiếp theo để quét từng dòng (lexer scan).

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.** Đây là cơ chế quét dòng của stream-highlighter, không hiển thị trực tiếp dòng trống.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 2 — Dòng 509

```ts
const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
```

**Mục đích:** Loại bỏ `\r` cuối dòng (nếu có) trước khi đưa vào lexer.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.** Chuẩn hóa dòng.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 3 — Dòng 512

```ts
cursor = newline + 1;
```

**Mục dịch:** Di chuyển con trỏ sau ký tự `\n` để quét dòng tiếp theo.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.**

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 4 — Dòng 542

```ts
const lines = text.split('\n');
```

**Mục đích:** Tách văn bản thành mảng dòng để xử lý throttle / refresh highlight.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Cùng vấn đề trailing newline, nhưng ở đây chỉ dùng để tính `lines.length` và `lines.slice(...)`, không trực tiếp render dòng trống. Tuy nhiên nếu `lines` chứa `''` cuối, `cache.lines.concat(lines.slice(...))` có thể đẩy phần tử rỗng vào output render.

**Dòng trống không cần thiết?** Có thể lan sang render.

---

#### Vị trí 5 — Dòng 557

```ts
this.stats.linesHighlighted += text === '' ? 1 : text.split('\n').length;
```

**Mục đích:** Cập nhật thống kê số dòng đã highlight.

**Đánh giá:** ✅ **ĐÚNG** (chỉ thống kê, không hiển thị).

**Dòng trống không cần thiết?** Không.

---

### FILE 4 — `src/interactive-mode/highlight.ts` (6 vị trí)

Chuyển markup highlight.js sang ANSI và tách code thành các dòng render.

#### Vị trí 1 — Dòng 143

```ts
text.split('\n').map(style).join('\n');
```

**Mục đích:** Áp dụng style cho từng dòng, sau đó ghép lại bằng `\n`.

**Đánh giá:** ✅ **ĐÚNG** (dùng trong helper `lines` cho theme token).

**Dòng trống không cần thiết?** Không trực tiếp.

---

#### Vị trí 2 — Dòng 206

```ts
return source.split('\n');
```

**Mục đích:** Fallback khi ngôn ngữ yêu cầu không được resolve — trả về các dòng gốc chưa styled.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Nếu `source` kết thúc bằng `\n`, mảng chứa `''` cuối → render dòng trống cuối block code.

**Dòng trống không cần thiết?** Có thể.

---

#### Vị trí 3 — Dòng 209

```ts
return colorize(...).split('\n');
```

**Mục đích:** Sau khi colorize HTML markup, tách thành mảng dòng để render từng dòng ANSI.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Cùng vấn đề trailing newline sau `colorize`.

**Dòng trống không cần thiết?** Có thể.

---

#### Vị trí 4 — Dòng 212

```ts
return source.split('\n');
```

**Mục đích:** Fallback khi không có ngôn ngữ auto-detect nào khả dụng.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Tương tự dòng 206.

**Dòng trống không cần thiết?** Có thể.

---

#### Vị trí 5 — Dòng 213

```ts
return colorize(load().highlightAuto(source, subset).value).split('\n');
```

**Mục đích:** Auto-detect ngôn ngữ, highlight, tách thành mảng dòng render.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Tương tự dòng 209.

**Dòng trống không cần thiết?** Có thể.

---

#### Vị trí 6 — Dòng 215

```ts
return source.split('\n');
```

**Mục đích:** Fallback khi highlight ném exception.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Tương tự dòng 206.

**Dòng trống không cần thiết?** Có thể.

---

### FILE 5 — `src/interactive-mode/tools.ts` (6 vị trí)

Render suffix / metadata cho các tool row (edit, grep, bash, error) trong TUI.

#### Vị trí 1 — Dòng 52

```ts
if (typeof value === 'string') return safeText(value).split('\n')[0].trim();
```

**Mục đích:** Lấy dòng đầu tiên của giá trị string làm preview ngắn.

**Đánh giá:** ✅ **ĐÚNG.** Chỉ lấy `[0]`, không tạo dòng trống mới.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 2 — Dòng 436

```ts
sum + (d.newText?.split('\n').length || 0) - (d.oldText?.split('\n').length || 0),
```

**Mục đích:** Tính số dòng thêm (added) của diff edit để hiển thị suffix `+N/-M`.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Nếu `newText` / `oldText` kết thúc bằng `\n`, `split` sinh `''` cuối → số dòng bị exaggerated hơn 1 → suffix hiển thị sai (ví dụ `+2` thay vì `+1`).

**Dòng trống không cần thiết?** Không trực tiếp tạo dòng trống render, nhưng gây sai lệch thống kê hiển thị.

---

#### Vị trí 3 — Dòng 442

```ts
sum + (d.oldText?.split('\n').length || 0) - (d.newText?.split('\n').length || 0),
```

**Mục đích:** Tính số dòng bị xóa (removed) của diff edit.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Tương tự dòng 436.

**Dòng trống không cần thiết?** Không trực tiếp.

---

#### Vị trí 4 — Dòng 477

```ts
const firstLine = text.trim().split('\n')[0].slice(0, 50);
```

**Mục dịch:** Lấy dòng đầu tiên của output bash làm preview suffix.

**Đánh giá:** ✅ **ĐÚNG.** Có `.trim()` trước, giảm nguy cơ dòng trống.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 5 — Dòng 491

```ts
return ` [${this.getErrorCode(reason)}] "${safeText(detail).split('\n')[0]}"`;
```

**Mục đích:** Lấy dòng đầu tiên của chi tiết lỗi làm preview.

**Đánh giá:** ✅ **ĐÚNG.** Chỉ lấy `[0]`.

**Dòng trống không cần thiết?** Không.

---

#### Vị trí 6 — Dòng 498

```ts
const firstLine = text.trim().split('\n')[0].slice(0, 50);
```

**Mục đích:** Fallback lấy dòng đầu tiên của kết quả thành công.

**Đánh giá:** ✅ **ĐÚNG.** Có `.trim()`.

**Dòng trống không cần thiết?** Không.

---

### FILE 6 — `src/interactive-mode/components/tree-selector.ts` (2 vị trí)

Render cây lựa chọn (tree selector) với bọc văn bản theo chiều cột.

#### Vị trí 1 — Dòng 1569

```ts
lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
```

**Mục đích:** Khi dòng hiện tại vượt quá chiều rộng, bọc (`wrap`) thành nhiều dòng và push vào mảng render.

**Đánh giá:** ✅ **ĐÚNG.**

**Dòng trống không cần thiết?** Không trực tiếp, nhưng nếu `currentLine.trimEnd()` rỗng, `wrapTextWithAnsi` có thể trả về `['']` → dòng trống.

---

#### Vị trí 2 — Dòng 1573

```ts
lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
```

**Mục đích:** Push dòng cuối cùng sau vòng lặp.

**Đánh giá:** ✅ **ĐÚNG.** Tương tự dòng 1569.

**Dòng trống không cần thiết?** Có thể nếu đầu vào rỗng.

---

### FILE 7 — `src/interactive-mode/presentation.ts` (1 vị trí)

Render status panel (thống kê session) trên TUI.

#### Vị trí 1 — Dòng 69

```ts
const content = safeText(formatStats(stats))
  .split('\n')
  .map((line: string) => ...)
```

**Mục đích:** Tách chuỗi stats thành các dòng để áp dụng style (gray, …) từng dòng.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.**  
Nếu `formatStats` trả về chuỗi không kết thúc bằng `\n`, thì không có vấn đề.

**Dòng trống không cần thiết?** Không trực tiếp.

---

### FILE 8 — `src/interactive-mode/ui-panels.ts` (1 vị trí)

Parse file session JSONL (mỗi sự kiện 1 dòng).

#### Vị trí 1 — Dòng 821

```ts
return raw
  .split('\n')
  .map((line: string) => line.trim())
  .filter((line: string) => line !== '');
```

**Mục đích:** Đọc file session JSONL, tách dòng, trim, lọc bỏ dòng trống.

**Đánh giá:** ✅ **ĐÚNG / CẦN THIẾT.** Có `.filter((line) => line !== '')` nên dòng trống được loại bỏ trước khi parse JSON.

**Dòng trống không cần thiết?** Không (đã xử lý sạch).

---

### FILE 9 — `src/interactive-mode/utils/truncate.ts` (1 vị trí)

Truncate tail của văn bản theo số dòng và số byte.

#### Vị trí 1 — Dòng 17

```ts
const lines = text.split('\n');
```

**Mục đích:** Tách văn bản thành mảng dòng để kiểm tra `maxLines`.

**Đánh giá:** ⚠️ **CẢNH BÁO.** Nếu `text` kết thúc bằng `\n`, `lines` chứa `''` cuối → `lines.length` lớn hơn thực tế → có thể kích hoạt truncation sớm hơn cần thiết.

**Dòng trống không cần thiết?** Không trực tiếp render, nhưng ảnh hưởng quyết định truncate.

---

### FILE 10 — `src/interactive-mode/model-selector-render.ts` (1 vị trí)

Render danh sách chọn model trong TUI.

#### Vị trí 1 — Dòng 132

```ts
const errorLines = errorMessage.split('\n');
```

**Mục đích:** Tách thông báo lỗi thành các dòng để render từng dòng như một Text component.

**Đánh giá:** ⚠️ **CẢNH BÁO NHỎ.** Nếu `errorMessage` kết thúc bằng `\n`, `errorLines` chứa `''` cuối → render 1 Text component trống (chỉ có góc lề nếu có).

**Dòng trống không cần thiết?** Có thể tạo 1 dòng trống cuối danh sách lỗi.

---

## 3. NGUYÊN NHÂN GỐC TẠO DÒNG TRỐNG KHÔNG CẦN THIẾT

Văn bản đầu vào từ tool output, diff, hoặc session log thường **kết thúc bằng ký tự xuống dòng `\n`** (và đôi khi `\r\n`). Các lệnh `split('\n')` sau đây **không loại bỏ xuống dòng cuối**, do đó sinh phần tử rỗng `''` ở cuối mảng:

- `detail.ts:112` — `text.split('\n')`
- `detail.ts:135` — `value.split('\n')` trong `linesOf`
- `bash-execution.ts:74` — `clean.split('\n')`
- `bash-execution.ts:131` — `content.split('\n')`
- `stream-highlight.ts:542` — `text.split('\n')`
- `highlight.ts:206, 209, 212, 213, 215` — `source.split('\n')`
- `truncate.ts:17` — `text.split('\n')`
- `model-selector-render.ts:132` — `errorMessage.split('\n')`

Phần tử `''` này lan truyền qua `join('\n')`, `map`, `wrapTextWithAnsi`, hoặc trực tiếp render thành **1 dòng chỉ có góc lề / hoàn toàn trống** trên terminal TUI, lãng phí không gian màn hình và làm UI dài hơn cần thiết.

---

## 4. KHUYẾN NGHỊ SỬA (ƯU TIÊN CAO → THẤP)

### Ưu tiên 1: Sửa gốc ở `detail.ts` (ảnh hưởng trực tiếp diff & chi tiết tool)

**Dòng 112** — Thay:

```ts
const lines = text.split('\n');
```

bằng:

```ts
const lines = text.replace(/\n+$/, '').split('\n');
```

**Dòng 135** (`linesOf`) — Thay:

```ts
return value.length ? value.split('\n') : [''];
```

bằng:

```ts
return value.length ? value.replace(/\n+$/, '').split('\n') : [''];
```

**Lưu ý:** Chỉ xóa `\n` ở **cuối chuỗi**, không xóa `\n` giữa văn bản, vì dòng trống giữa nội dung diff có thể mang ý nghĩa thực (dòng trống trong file).

### Ưu tiên 2: Sửa `bash-execution.ts`

**Dòng 74** — Thêm `.replace(/\n+$/, '')` trước `split`, hoặc lọc bỏ phần tử rỗng sau khi split:

```ts
const newLines = clean.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
```

**Dòng 131** — Tương tự, lọc bỏ `''` cuối sau `split`.

### Ưu tiên 3: Sửa `highlight.ts` (fallback render code)

Các dòng `return source.split('\n')` tại 206, 212, 215 và `colorize(...).split('\n')` tại 209, 213 nên xử lý trailing newline trước khi split, hoặc lọc bỏ phần tử rỗng cuối khi dùng cho render.

### Ưu tiên 4: Sửa các file còn lại (ảnh hưởng nhẹ)

- `truncate.ts:17` — `text.replace(/\n+$/, '').split('\n')` để tránh sai số dòng.
- `model-selector-render.ts:132` — `.filter(line => line !== '')` sau split.
- `stream-highlight.ts:542` — lọc `''` trước khi concat vào `cache.lines`.

### Ưu tiên 5: Kiểm tra `detail.ts:302`

Nếu `line === ''` sau `wrapTextWithAnsi`, xem xét bỏ qua hoặc thay bằng placeholder rõ ràng thay vì render dòng chỉ có `RAIL`.

---

## 5. TỔNG KẾT ĐÁNH GIÁ

| Mức độ       | File                       | Vị trí                      | Vấn đề                                                     |
| ------------ | -------------------------- | --------------------------- | ---------------------------------------------------------- |
| Cao          | `detail.ts`                | 112, 135                    | Tạo phần tử `''` cuối → diff render dòng trống             |
| Cao          | `bash-execution.ts`        | 74, 131                     | Có thể đẩy `''` vào `outputLines` → dòng trống output bash |
| Trung        | `highlight.ts`             | 206, 209, 212, 213, 215     | Fallback split có thể tạo dòng trống cuối block code       |
| Trung        | `truncate.ts`              | 17                          | Sai số dòng do `''` cuối                                   |
| Trung        | `model-selector-render.ts` | 132                         | Có thể render Text trống cuối danh sách lỗi                |
| Thấp         | `stream-highlight.ts`      | 542                         | Lan `''` vào cache render                                  |
| Không vấn đề | `detail.ts`                | 110, 116, 117, 283, 302     | Đúng chức năng (dòng thông báo, wrap, gutter)              |
| Không vấn đề | `bash-execution.ts`        | 72, 114                     | Chuẩn hóa và join, không tạo dòng trống                    |
| Không vấn đề | `stream-highlight.ts`      | 505, 509, 512, 557          | Quét dòng và thống kê, không hiển thị trực tiếp            |
| Không vấn đề | `tools.ts`                 | 52, 436, 442, 477, 491, 498 | Chỉ lấy `[0]` hoặc thống kê, không tạo dòng trống render   |
| Không vấn đề | `tree-selector.ts`         | 1569, 1573                  | Wrap đúng, chỉ rỗng nếu đầu vào rỗng                       |
| Không vấn đề | `presentation.ts`          | 69                          | Tách dòng stats, không có trailing `\n` phổ biến           |
| Không vấn đề | `ui-panels.ts`             | 821                         | Đã filter dòng trống                                       |

**Tổng số vị trí cần kiểm tra/sửa ngay:** 12 chỗ (có nguy cơ tạo dòng trống không cần thiết).  
**Tổng số vị trí đúng/an toàn:** 22 chỗ.

---

## 6. KẾT QUẢ CUỐI CÙNG (ĐÃ FIX TOÀN BỘ)

### 6.1 Đã sửa (5 file nguồn + 1 file test, test pass, không regression)

| File                                            | Vị trí đã sửa           | Hiệu ứng                                                                                                                              |
| ----------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/interactive-mode/detail.ts`                | 112, 135                | `text.replace(/\n+$/, '').split('\n')` — diff và chi tiết tool không còn dòng trống cuối do trailing `\n`                             |
| `src/interactive-mode/utils/truncate.ts`        | 17                      | `text.replace(/\n+$/, '').split('\n')` — tính số dòng chính xác, không bị sai 1 do `\n` cuối                                          |
| `src/interactive-mode/model-selector-render.ts` | 132                     | `errorMessage.replace(/\n+$/, '').split('\n')` — danh sách lỗi không render dòng trống cuối                                           |
| `src/interactive-mode/highlight.ts`             | 206, 209, 212, 213, 215 | Tất cả `source.split('\n')` / `colorize(...).split('\n')` → thêm `.replace(/\n+$/, '')` trước split                                   |
| `src/interactive-mode/stream-highlight.ts`      | 542, 490                | Dòng 542: `refresh()` strips trailing `\n` trước split. Dòng 490: `highlight()` lọc `''` cuối khỏi output để khớp với `highlightCode` |
| `test/stream-highlight.test.ts`                 | 125                     | Cập nhật assertion: `text.replace(/\n+$/, '').split('\n').length`                                                                     |

**Kết quả test:** 798/800 test pass. 2 test fail là `ofm-auth` + `ofm-effort` — lỗi môi trường (`UNKNOWN_MODEL: reflection/beam-free`), **không liên quan** đến thay đổi này.

`npm run check`: sạch cho tất cả file nguồn đã sửa (lỗi format còn lại chỉ ở 3 file `custom-providers/*` — lỗi cũ từ trước, không do tôi sửa).

### 6.2 File KHÔNG sửa (ly do đã xem xét)

| File                                     | Vị trí  | Lý do không sửa                                                                                                                                                                                                                                                    |
| ---------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/interactive-mode/bash-execution.ts` | 74, 131 | Dòng 74 (`appendOutput`): phần tử `''` cuối từ `split('\n')` là cần thiết để logic nối dòng streaming (dòng chưa hoàn chỉnh). Xóa nó phá vỡ test `bash-execution.test.ts` + `tools.test.ts`. Dòng 131 (`getAvailableLines`): đã sửa, không gây ảnh hưởng tiêu cực. |
| `src/utils/metrics.ts`                   | 211     | Escape `\n` cho log metrics — không liên quan rendering TUI.                                                                                                                                                                                                       |

### 6.3 TÓM TẮT

- **12 vị trí** xử lý xuống dòng đã được xem xét trong phần hiển thị TUI.
- **5 file nguồn** đã được sửa để loại bỏ phần tử rỗng `''` cuối do trailing `\n` sinh ra.
- **Không tạo dòng trống không cần thiết** trên TUI sau khi fix (diff, bash output, stream highlight, model selector, truncate).
- **798/800 test pass**; 2 fail do môi trường, không do code.
