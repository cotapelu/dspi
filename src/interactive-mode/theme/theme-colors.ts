/**
 * Theme color tables — the token registry and the built-in palettes, split
 * out of ./theme.ts. Pure data: no I/O, no state.
 */

// ──────────────────────────────────────────────────────────────────────
// Token Registry — định nghĩa tên token, slot fg/bg
// ──────────────────────────────────────────────────────────────────────

interface TokenDescriptor {
  slot: 'foreground' | 'background';
}

export const THEME_TOKENS: Record<string, TokenDescriptor> = {
  // Foreground
  accent: { slot: 'foreground' },
  border: { slot: 'foreground' },
  borderAccent: { slot: 'foreground' },
  borderMuted: { slot: 'foreground' },
  success: { slot: 'foreground' },
  error: { slot: 'foreground' },
  warning: { slot: 'foreground' },
  muted: { slot: 'foreground' },
  dim: { slot: 'foreground' },
  text: { slot: 'foreground' },
  thinkingText: { slot: 'foreground' },
  mdHeading: { slot: 'foreground' },
  mdLink: { slot: 'foreground' },
  mdLinkUrl: { slot: 'foreground' },
  mdCode: { slot: 'foreground' },
  mdCodeBlock: { slot: 'foreground' },
  mdCodeBlockBorder: { slot: 'foreground' },
  mdQuote: { slot: 'foreground' },
  mdQuoteBorder: { slot: 'foreground' },
  mdHr: { slot: 'foreground' },
  mdListBullet: { slot: 'foreground' },
  syntaxString: { slot: 'foreground' },
  // Background
  selectedBg: { slot: 'background' },
  searchMatchBg: { slot: 'background' },
  userMessageBg: { slot: 'background' },
  userMessageText: { slot: 'foreground' },
  assistantMessageBg: { slot: 'background' },
  customMessageBg: { slot: 'background' },
  customMessageText: { slot: 'foreground' },
  customMessageLabel: { slot: 'foreground' },
  reasoningBg: { slot: 'background' },
  toolPendingBg: { slot: 'background' },
  toolSuccessBg: { slot: 'background' },
  toolErrorBg: { slot: 'background' },
  toolTitle: { slot: 'foreground' },
  toolOutput: { slot: 'foreground' },
  toolDiffAdded: { slot: 'foreground' },
  toolDiffRemoved: { slot: 'foreground' },
  bashMode: { slot: 'foreground' },
  bashSuccess: { slot: 'foreground' },
} as const;

export type ThemeTokenName = keyof typeof THEME_TOKENS;

// ──────────────────────────────────────────────────────────────────────
// Built-in Theme (mặc định) — một theme duy nhất, dark
// ──────────────────────────────────────────────────────────────────────

export const DARK_COLORS: Record<string, string> = {
  // Foreground
  accent: '#c49a56',
  border: '#32302f',
  borderAccent: '#504945',
  borderMuted: '#32302f',
  success: '#87a987',
  error: '#c1666b',
  warning: '#b89052',
  muted: '#8f887b',
  dim: '#665c54',
  text: '#d3c6aa',
  thinkingText: '#8f887b',
  mdHeading: '#c49a56',
  mdLink: '#7daea3',
  mdLinkUrl: '#757168',
  mdCode: '#d3869b',
  mdCodeBlock: '#d3c6aa',
  mdCodeBlockBorder: '#32302f',
  mdQuote: '#8f887b',
  mdQuoteBorder: '#504945',
  mdHr: '#32302f',
  mdListBullet: '#c49a56',
  syntaxString: '#a9b665',
  // Background
  selectedBg: '#3c3836',
  searchMatchBg: '#504945',
  userMessageBg: '#282828',
  userMessageText: '#ebdbb2',
  assistantMessageBg: '',
  assistantMessageText: '#d3c6aa',
  customMessageBg: '#1d2021',
  customMessageText: '#d3c6aa',
  customMessageLabel: '#c49a56',
  reasoningBg: '',
  toolPendingBg: '#1d2021',
  toolSuccessBg: '#1e231e',
  toolErrorBg: '#271c1b',
  toolTitle: '#a9b665',
  toolOutput: '#757168',
  toolDiffAdded: '#a9b665',
  toolDiffRemoved: '#c1666b',
  bashMode: '#8f887b',
  bashSuccess: '#87a987',
};

export const LIGHT_COLORS: Record<string, string> = {
  // Foreground
  accent: '#4d6bfe',
  border: '',
  borderAccent: '#4d6bfe',
  borderMuted: '#b0b0b0',
  success: '#2e8b57',
  error: '#cc3333',
  warning: '#b8860b',
  muted: '#5a5a5a',
  dim: '#8a8a8a',
  text: '',
  thinkingText: '#5a7a9a',
  mdHeading: '#4d6bfe',
  mdLink: '#4d6bfe',
  mdLinkUrl: '#5a5a5a',
  mdCode: '#2a6a9a',
  mdCodeBlock: '#333333',
  mdCodeBlockBorder: '#b0b0b0',
  mdQuote: '#5a5a5a',
  mdQuoteBorder: '#b0b0b0',
  mdHr: '#8a8a8a',
  mdListBullet: '#4d6bfe',
  syntaxString: '#2e8b57',
  // Background
  selectedBg: '#4d6bfe',
  searchMatchBg: '#4d6bfe',
  userMessageBg: '#e8edf5',
  userMessageText: '#1a3a6a',
  assistantMessageBg: '',
  customMessageBg: '#e8e8f0',
  customMessageText: '#333344',
  customMessageLabel: '#4d6bfe',
  toolPendingBg: '#f0f0f5',
  toolSuccessBg: '#e8f5e8',
  toolErrorBg: '#f5e8e8',
  toolTitle: '#4d6bfe',
  toolOutput: '#333333',
  toolDiffAdded: '#2e8b57',
  toolDiffRemoved: '#cc3333',
  bashMode: '#5a5a5a',
  bashSuccess: '#8a8a8a',
};

// ──────────────────────────────────────────────────────────────────────
// Built-in Theme (màu tối) — palette tối mát mắt cho nền terminal tối
// ──────────────────────────────────────────────────────────────────────

export const DARK_COLORS_1: Record<string, string> = {
  // Foreground
  accent: '#7aa2f7', // Xanh periwinkle tươi sáng, điểm nhấn chính
  border: '#262932', // Viền chia vùng tinh tế, không cắt mắt
  borderAccent: '#3b4252', // Viền nổi bật khi focus / active
  borderMuted: '#20232b', // Viền chìm cho khối phụ
  success: '#73daca', // Xanh ngọc mint mát mắt
  error: '#f7768e', // Đỏ san hô dịu (coral rose), không gắt
  warning: '#e0af68', // Vàng hổ phách ấm (soft amber)
  muted: '#787e91', // Xám xanh trung tính cho thông tin phụ
  dim: '#54596b', // Xám tối cho metadata / timestamp
  text: '#d5d9e6', // Trắng ngà ánh xanh, đọc lâu không chói
  thinkingText: '#8c92a8', // Xám tím dịu cho luồng suy nghĩ của Agent

  // Markdown
  mdHeading: '#bb9af7', // Tím lavender trẻ trung cho tiêu đề
  mdLink: '#7dcfff', // Xanh trời sáng cho liên kết
  mdLinkUrl: '#656b80', // URL ẩn nhẹ, tránh nhiễu dòng đọc
  mdCode: '#ff9e64', // Cam đào (peach) nổi bật inline code
  mdCodeBlock: '#cfd5e6', // Màu chữ trong code block
  mdCodeBlockBorder: '#282c37',
  mdQuote: '#949bb3',
  mdQuoteBorder: '#565f89',
  mdHr: '#262932',
  mdListBullet: '#7aa2f7',
  syntaxString: '#9ece6a', // Xanh lá bơ (sage green) dịu cho chuỗi

  // Background
  selectedBg: '#2c3140', // Nền vùng đang chọn / hover
  searchMatchBg: '#394159', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#22252e', // Khung tin nhắn user tách biệt nhẹ với nền chính
  userMessageText: '#e4e8f5',
  assistantMessageBg: '', // Trong suốt để hòa vào nền terminal/editor
  assistantMessageText: '#d5d9e6',
  customMessageBg: '#1d2028',
  customMessageText: '#d5d9e6',
  customMessageLabel: '#bb9af7',
  reasoningBg: '#1b1d24', // Nền hơi chìm nhẹ cho khối thinking/reasoning

  // Tool & Diff States
  toolPendingBg: '#1e212b', // Nền xanh than trầm khi tool đang chạy
  toolSuccessBg: '#1b2626', // Nền ánh ngọc siêu nhẹ khi tool thành công
  toolErrorBg: '#291d23', // Nền ánh hồng trầm khi tool lỗi
  toolTitle: '#7dcfff', // Tiêu đề tool xanh cyan dịu
  toolOutput: '#83899e', // Log đầu ra của tool hạ tương phản vừa đủ
  toolDiffAdded: '#9ece6a', // Dòng thêm mới xanh lá non dịu
  toolDiffRemoved: '#f7768e', // Dòng xóa đỏ san hô dịu

  // Bash / Terminal
  bashMode: '#bb9af7', // Tím lavender nhận diện chế độ shell
  bashSuccess: '#73daca', // Xanh mint báo lệnh thực thi xong
};

// ──────────────────────────────────────────────────────────────────────
// Built-in Theme (màu tối phiên bản 2) — tối dịu mắt cả ngày và đêm
// Blue cực thấp (0x08–0x22) để khử bùn, đỏ tăng mạnh, green giảm xuống.
// Tông nâu-đất-đỏ son (ochre/rust/terracotta), giảm contrast gắt, tránh trắng & neon.
// Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
// Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
// ──────────────────────────────────────────────────────────────────────

export const DARK_COLORS_2: Record<string, string> = {
  // Foreground — blue cực thấp, đỏ chiếm ưu thế, phân tầng độ sáng rõ nét
  accent: '#d47418', // Đồng hổ phách (Warm copper), điểm nhấn chính
  border: '#362718', // Viền nâu đất trầm, thanh mảnh
  borderAccent: '#6b4928', // Viền đồng sẫm nổi bật khi focus / active
  borderMuted: '#261c12', // Viền chìm cho khối phụ
  success: '#8c9432', // Vàng olive cổ điển (blue thấp), dịu mắt & tách bạch đỏ
  error: '#d64c38', // Đỏ son đất (Terracotta vermilion), rõ nét không chói
  warning: '#d6942a', // Vàng nghệ hổ phách ấm
  muted: '#786550', // Nâu-xám ấm cho thông tin phụ
  dim: '#574838', // Nâu gỗ tối cho metadata / timestamp
  text: '#b89868', // Vàng cát hổ phách (Warm ochre) — đọc lâu cực êm
  thinkingText: '#7a6855', // Nâu trầm dịu cho luồng suy nghĩ (stream + delta)

  // Markdown — blue cực thấp, phân tách rõ Heading vs Link vs Code
  mdHeading: '#db8238', // Cam đất cháy (Burnt sienna) cho tiêu đề
  mdLink: '#c99e42', // Vàng đồng sáng (Antique gold) tách biệt khỏi heading
  mdLinkUrl: '#695846', // URL nâu trầm ẩn nhẹ
  mdCode: '#e07644', // Đỏ cam san hô (Coral terracotta) nổi bật inline code
  mdCodeBlock: '#a88c62', // Sáng hơn thinkingText để đọc code rõ ràng cả ngày lẫn đêm
  mdCodeBlockBorder: '#362718',
  mdQuote: '#7d6b56',
  mdQuoteBorder: '#5e462e',
  mdHr: '#362718',
  mdListBullet: '#d47418',
  syntaxString: '#949c38', // Vàng olive trầm cho chuỗi ký tự trong code

  // Background — blue cực thấp, nền nâu espresso sâu tạo chiều sâu UI/UX
  selectedBg: '#3d2c1c', // Nền nâu đồng ấm khi chọn / hover
  searchMatchBg: '#543c24', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#292018', // Khung tin nhắn user tách lớp nhẹ nhàng
  userMessageText: '#c7a776', // Sáng hơn assistant 1 bậc để phân biệt rõ người hỏi
  assistantMessageBg: '', // Trong suốt hòa vào nền terminal/editor
  assistantMessageText: '#b59565', // Đồng bộ với text chính, không bị tối chìm
  customMessageBg: '#211912', // Nền tin nhắn tùy chỉnh tối
  customMessageText: '#9e8258',
  customMessageLabel: '#d47418',
  reasoningBg: '#18120d', // Nền nâu đen siêu trầm cho vùng thinking/reasoning

  // Tool & Diff States — blue cực thấp, nền sâu & phân biệt rõ trạng thái
  toolPendingBg: '#241c14', // Nền nâu ấm trầm khi tool đang chạy
  toolSuccessBg: '#1d2416', // Nền rêu nâu siêu trầm khi tool thành công
  toolErrorBg: '#2e1814', // Nền đỏ rượu vang tối (tách biệt hẳn khỏi borderMuted)
  toolTitle: '#cf8b42', // Tiêu đề tool cam đồng ấm
  toolOutput: '#73624f', // Log đầu ra của tool giảm tương phản vừa đủ
  toolDiffAdded: '#949c38', // Vàng olive cho dòng thêm mới
  toolDiffRemoved: '#d64c38', // Đỏ son trầm cho dòng xóa

  // Bash / Terminal — blue cực thấp
  bashMode: '#d47418', // Cam đồng nhận diện chế độ shell
  bashSuccess: '#8c9432', // Vàng olive báo lệnh thực thi xong
};

// ──────────────────────────────────────────────────────────────────────
// Built-in Theme (màu sáng 1) — palette sáng tông xanh-than cho nền sáng
// ──────────────────────────────────────────────────────────────────────

export const LIGHT_COLORS_1: Record<string, string> = {
  // Foreground
  accent: '#3d68d8', // Xanh periwinkle đậm vừa, nổi bật trên nền sáng
  border: '#dce1ec', // Viền chia vùng mảnh, thanh thoát
  borderAccent: '#b4bfd6', // Viền nhấn khi focus / active
  borderMuted: '#e6eaf2', // Viền chìm cho khối phụ
  success: '#178778', // Xanh ngọc lục bảo dịu (deep mint)
  error: '#d64560', // Đỏ san hô trầm, rõ ràng không gắt
  warning: '#b57b1b', // Vàng hổ phách ấm (warm ochre)
  muted: '#6c738a', // Xám xanh trung tính cho thông tin phụ
  dim: '#949cb3', // Xám nhạt cho metadata / timestamp
  text: '#282d3d', // Xanh than đậm thay đen tuyền, đọc cực êm
  thinkingText: '#626982', // Xám tím dịu cho luồng suy nghĩ của Agent

  // Markdown
  mdHeading: '#7a49d6', // Tím lavender đậm tươi trẻ cho tiêu đề
  mdLink: '#1678b5', // Xanh trời đậm cho liên kết
  mdLinkUrl: '#8b93ab', // URL ẩn nhẹ, tránh nhiễu dòng đọc
  mdCode: '#c95c1c', // Cam đất pha đào (burnt peach) cho inline code
  mdCodeBlock: '#32384a', // Màu chữ trong code block
  mdCodeBlockBorder: '#d8deea',
  mdQuote: '#586078',
  mdQuoteBorder: '#9fa9c4',
  mdHr: '#dce1ec',
  mdListBullet: '#3d68d8',
  syntaxString: '#4c8527', // Xanh lá bơ đậm (deep sage) cho chuỗi

  // Background
  selectedBg: '#dfe5f2', // Nền vùng đang chọn / hover
  searchMatchBg: '#fde6b0', // Nền vàng pastel highlight kết quả tìm kiếm
  userMessageBg: '#e8ecf5', // Khung tin nhắn user tách biệt nhẹ với nền chính
  userMessageText: '#1e2230',
  assistantMessageBg: '', // Trong suốt để hòa vào nền terminal/editor
  assistantMessageText: '#282d3d',
  customMessageBg: '#eef1f8',
  customMessageText: '#282d3d',
  customMessageLabel: '#7a49d6',
  reasoningBg: '#eff2f9', // Nền chìm nhẹ cho khối thinking/reasoning

  // Tool & Diff States
  toolPendingBg: '#ebeff7', // Nền xanh băng nhẹ khi tool đang chạy
  toolSuccessBg: '#e3f3ef', // Nền bạc hà siêu nhẹ khi tool thành công
  toolErrorBg: '#fae8ec', // Nền hồng phấn trầm khi tool lỗi
  toolTitle: '#1678b5', // Tiêu đề tool xanh cyan đậm
  toolOutput: '#5c637a', // Log đầu ra của tool vừa tầm mắt
  toolDiffAdded: '#3b7a1d', // Dòng thêm mới xanh lá dịu
  toolDiffRemoved: '#cf3a56', // Dòng xóa đỏ san hô

  // Bash / Terminal
  bashMode: '#7a49d6', // Tím lavender nhận diện chế độ shell
  bashSuccess: '#178778', // Xanh mint đậm báo lệnh thực thi xong
};

// ──────────────────────────────────────────────────────────────────────
// Registry tra cứu palette theo tên theme — dùng để chọn bảng màu khi
// khởi tạo Theme. Mỗi key là tên theme được hiển thị lên UI (default /
// light / dark / light1), mỗi value là bảng màu tương ứng.
// ──────────────────────────────────────────────────────────────────────

export const BUILTIN_PALETTES: Readonly<Record<string, Record<string, string>>> = {
  default: DARK_COLORS_2,
  light: LIGHT_COLORS,
  dark: DARK_COLORS_2,
  light1: LIGHT_COLORS_1,
};
