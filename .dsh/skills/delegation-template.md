---
name: delegation-template
description: Standardized prompt template for delegating tasks to AI agents with clear completion criteria and evidence requirements
---

# Skill: Delegation Template (PROMPT 4)

**Source:** Lauren's Prompt Craft — Standard command for delegating work to AI

---

## Purpose

Standardized prompt template for delegating tasks to AI agents. Ensures:

- Clear goal definition
- Explicit completion criteria
- Required evidence/verification
- Proper context handoff

---

## Template

```markdown
Tôi muốn thực hiện công việc sau:

[Mô tả mục tiêu bằng một câu rõ ràng. Không cần hướng dẫn từng bước.]

**Tiêu chí hoàn thành:**
[Mô tả những điều kiện cụ thể để xác định công việc đã hoàn thành hay chưa.]

**Những điều cần lưu ý:**
[Ví dụ: Phải tái hiện được lỗi trước khi sửa. Không được thay đổi định dạng đầu ra hiện tại. Không được làm hỏng các chức năng khác.]

Hãy chủ động lựa chọn phương pháp thực hiện phù hợp nhất.
Sau khi hoàn thành, bắt buộc phải cung cấp bằng chứng từ kết quả chạy thực tế, chẳng hạn:

- Kết quả đầu ra.
- Ảnh chụp màn hình.
- Kết quả kiểm thử.
- So sánh trước và sau khi thay đổi.

Chỉ nói "đã biên dịch thành công" hoặc "đã sửa xong" là chưa đủ.
Tôi cần bằng chứng chứng minh rằng kết quả thực sự đáp ứng yêu cầu.
```

---

## Usage Examples

### Feature: Add new slash command

```markdown
Tôi muốn thực hiện công việc sau:

Thêm slash command `/compact-history` để nén lịch sử hội thoại theo ngày.

**Tiêu chí hoàn thành:**

- Command xuất hiện trong `/help`
- Chạy được không lỗi
- Nén đúng số lượng tin nhắn
- Có test tự động

**Những điều cần lưu ý:**

- Không thay đổi định dạng history hiện tại
- Tái sử dụng logic nén có sẵn (compaction.ts)
- Thêm test trong test/commands.test.ts
```

### Bug Fix: Session selector crash

```markdown
Tôi muốn thực hiện công việc sau:

Sửa lỗi session selector crash khi có session tên chứa ký tự đặc biệt.

**Tiêu chí hoàn thành:**

- Tái hiện được lỗi trước khi sửa
- Session selector mở được với tên đặc biệt
- Không crash khi nhập Unicode, emoji, dấu ngoặc
- Thêm regression test

**Những điều cần lưu ý:**

- Kiểm tra session-selector.ts và session-selector-search.ts
- Escape đúng ký tự trong regex/search
- Không làm hỏng search/filter hiện tại
```

### Refactor: Extract shared panel logic

```markdown
Tôi muốn thực hiện công việc sau:

Tách logic chung của các panel (DynamicBorder, header, footer) thành component tái sử dụng.

**Tiêu chí hoàn thành:**

- Giảm code duplicate ít nhất 30%
- Tất cả panel hiện tại vẫn hoạt động
- Component mới có test
- Không tăng bundle size

**Những điều cần lưu ý:**

- Xem DynamicBorder pattern trong 20+ components
- Tạo BasePanel hoặc PanelWrapper component
- Cập nhật exports trong components/index.ts
```

---

## Verification Checklist (AI must provide)

After completing, AI must show:

| Evidence                          | Required?        |
| --------------------------------- | ---------------- |
| `npm run check` passes            | ✅ Yes           |
| `npm test` passes (240/240)       | ✅ Yes           |
| `npm run bench` passes (6/6)      | ✅ Yes           |
| Screenshots/output for UI changes | If UI change     |
| Before/after comparison           | If refactor/perf |
| Test file for new logic           | ✅ Yes           |

---

## Anti-Patterns to Avoid

| ❌ Don't                          | ✅ Do                                |
| --------------------------------- | ------------------------------------ |
| "Fix it" without criteria         | Define exact completion criteria     |
| "Make it faster" without baseline | Measure before/after with benchmarks |
| "Refactor this" without scope     | Specify which files, what patterns   |
| Accept "it compiles"              | Require test evidence                |
| Skip edge cases                   | Add regression tests                 |

---

## For lazydsh Specifics

When delegating lazydsh tasks, also include:

```markdown
**Bối cảnh lazydsh:**

- File liên quan: [src/interactive-mode/...]
- Patterns hiện tại: [DynamicBorder, theme tokens, ctx functions]
- Rules bắt buộc: [ESLint lazydsh/* rules, no-sync-io-in-async, panel-dismiss-in-finally, ctx-function-wrapper]
- Test command: `npm run check && npm test && npm run bench`
```

---

## Related Skills

- `.dsh/skills/executable-agent-guides.md` — How constraints are enforced
- `.dsh/skills/prompt-craft.md` — Full philosophy (8 principles, 12 prompts)
- `AGENTS.md` — Architecture contracts + ESLint rules reference
