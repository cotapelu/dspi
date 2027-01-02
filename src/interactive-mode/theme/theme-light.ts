/**
 * Built-in light color palettes + theme registry — pure data, no I/O, no state.
 * Light palettes are separated from theme-palettes.ts so each source module
 * stays under the project MAX_FILE_LINES limit (500).
 */

import {
  DARK_COLORS_2,
  DARK_COLORS_3,
  DARK_COLORS_4,
  DARK_COLORS_5,
  DARK_COLORS_6,
} from './theme-palettes.ts';

/**
 * Metadata hiển thị cho từng chủ đề built-in — dùng để picker / config browser
 * hiển thị tên đẹp, mô tả, mùa, loại sáng/tối. BUILTIN_PALETTES giữ vai trò
 * cung cấp dữ liệu màu (tên theme → Record<token, hex>), BUILTIN_COLORS giữ
 * vai trò cung cấp chữ/mô tả (tên theme → profile). Hai biến không đè nhau.
 */
export interface BuiltinColorProfile {
  label: string; // tên hiển thị trên UI
  season: string; // Mùa thu / Mùa đông / Mùa hè / Mùa xuân / –
  description: string; // mô tả 1 dòng dưới tên
  isDark: boolean; // tema tối hay sáng
}

/** Metadata của mọi chủ đề built-in. */
export const BUILTIN_COLORS: Readonly<Record<string, BuiltinColorProfile>> = {
  default: {
    label: 'Mặc định (bản 2)',
    season: '–',
    description: 'Nâu espresso, blue cực thấp',
    isDark: true,
  },
  dark: {
    label: 'Tối (bản 2)',
    season: '–',
    description: 'Nâu espresso, blue cực thấp',
    isDark: true,
  },
  dark3: {
    label: 'Mùa thu lá vàng',
    season: 'Thu',
    description: 'Vàng lá phong, mật ong, rêu úa',
    isDark: true,
  },
  dark4: {
    label: 'Mùa đông trầm ấm',
    season: 'Đông',
    description: 'Đá phiến, thông tuyết, ánh lò sưởi',
    isDark: true,
  },
  dark5: {
    label: 'Mùa hè nhiệt đới',
    season: 'Hè',
    description: 'Xanh ngọc biển, cát hoàng hôn, san hô dịu',
    isDark: true,
  },
  dark6: {
    label: 'Mùa xuân chồi non',
    season: 'Xuân',
    description: 'Chồi non, hoa đào phấn, ngà nắng',
    isDark: true,
  },
  light: { label: 'Sáng', season: '–', description: 'Tông xanh-than nền sáng', isDark: false },
  light1: {
    label: 'Sáng 1',
    season: '–',
    description: 'Xanh-than đậm thay đen tuyền',
    isDark: false,
  },
};

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu sáng) — palette sáng tông xanh
──────────────────────────────────────────────────────────────────────*/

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

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu sáng 1) — palette sáng tông xanh-than cho nền sáng
──────────────────────────────────────────────────────────────────────*/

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

/*──────────────────────────────────────────────────────────────────────
  Registry tra cứu palette theo tên theme — dùng để chọn bảng màu khi
  khởi tạo Theme. Mỗi key là tên theme được hiển thị lên UI (default /
  light / dark / dark3 / dark4 / dark5 / dark6 / light1), mỗi value là bảng
  màu tương ứng.
──────────────────────────────────────────────────────────────────────*/

export const BUILTIN_PALETTES: Readonly<Record<string, Record<string, string>>> = {
  default: DARK_COLORS_2,
  light: LIGHT_COLORS,
  dark: DARK_COLORS_2,
  dark3: DARK_COLORS_3,
  dark4: DARK_COLORS_4,
  dark5: DARK_COLORS_5,
  dark6: DARK_COLORS_6,
  light1: LIGHT_COLORS_1,
};
