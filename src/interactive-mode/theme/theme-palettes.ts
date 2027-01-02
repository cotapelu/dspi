/**
 * Built-in dark color palettes — pure data tables, no I/O, no state.
 * Each palette maps every ThemeTokenName to a hex color ('' = transparent/inherit).
 * Kept in a dedicated file so each source module stays under the project
 * MAX_FILE_LINES limit (500).
 */

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (mặc định) — một theme duy nhất, dark
──────────────────────────────────────────────────────────────────────*/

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

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối) — palette tối mát mắt cho nền terminal tối
──────────────────────────────────────────────────────────────────────*/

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

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối phiên bản 2) — tối dịu mắt cả ngày và đêm
  Blue cực thấp (0x08–0x22) để khử bùn, đỏ tăng mạnh, green giảm xuống.
  Tông nâu-đất-đỏ son (ochre/rust/terracotta), giảm contrast gắt, tránh trắng & neon.
  Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
  Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
──────────────────────────────────────────────────────────────────────*/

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

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối phiên bản 3 — Mùa thu lá vàng) — dịu mắt ngày & đêm
  Blue cực thấp (0x06–0x1e) chống mỏi mắt, tăng sắc vàng thu (amber/gold/maple).
  Bảng màu lấy cảm hứng từ lá phong vàng, mật ong sẫm, gỗ sồi và rêu cuối thu.
  Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
  Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
──────────────────────────────────────────────────────────────────────*/

export const DARK_COLORS_3: Record<string, string> = {
  // Foreground — sắc vàng thu ấm áp, phân tầng độ sáng rõ nét
  accent: '#e09a1e', // Vàng lá phong rực ấm (Golden maple), điểm nhấn chính
  border: '#362c16', // Viền gỗ sồi nâu vàng trầm
  borderAccent: '#735b22', // Viền vàng đồng nổi bật khi focus / active
  borderMuted: '#241d0f', // Viền chìm cho khối phụ
  success: '#96a132', // Rêu vàng cuối thu (Autumn moss), dịu mắt & tách bạch
  error: '#d9532f', // Đỏ lá phong chín (Crimson maple), rõ nét không chói
  warning: '#e6a822', // Vàng nghệ mật ong ấm
  muted: '#7a6e4e', // Nâu vàng úa cho thông tin phụ
  dim: '#595036', // Nâu vỏ cây tối cho metadata / timestamp
  text: '#c7b075', // Vàng lúa mạch ấm (Warm wheat) — đọc lâu cực êm
  thinkingText: '#7d7252', // Nâu rêu trầm dịu cho luồng suy nghĩ (stream + delta)

  // Markdown — phân tách rõ Heading vs Link vs Code theo sắc độ mùa thu
  mdHeading: '#eba828', // Vàng hổ phách sáng (Amber gold) cho tiêu đề
  mdLink: '#c7b346', // Vàng cúc thu (Chrysanthemum gold) tách biệt khỏi heading
  mdLinkUrl: '#6b6043', // URL nâu vàng trầm ẩn nhẹ
  mdCode: '#e37e36', // Cam bí ngô trầm (Muted pumpkin) nổi bật inline code
  mdCodeBlock: '#b59f68', // Sáng hơn thinkingText để đọc code rõ ràng cả ngày lẫn đêm
  mdCodeBlockBorder: '#362c16',
  mdQuote: '#827654',
  mdQuoteBorder: '#615029',
  mdHr: '#362c16',
  mdListBullet: '#e09a1e',
  syntaxString: '#9ea838', // Xanh lá úa mùa thu cho chuỗi ký tự trong code

  // Background — nền nâu gỗ sồi & lá mục tạo chiều sâu UI/UX
  selectedBg: '#3d3319', // Nền vàng nâu ấm khi chọn / hover
  searchMatchBg: '#57471f', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#292214', // Khung tin nhắn user tách lớp nhẹ nhàng
  userMessageText: '#d6be82', // Sáng hơn assistant 1 bậc để phân biệt rõ người hỏi
  assistantMessageBg: '', // Trong suốt hòa vào nền terminal/editor
  assistantMessageText: '#c4ad72', // Đồng bộ với text chính, không bị tối chìm
  customMessageBg: '#211b10', // Nền tin nhắn tùy chỉnh tối
  customMessageText: '#ab9661',
  customMessageLabel: '#e09a1e',
  reasoningBg: '#17130a', // Nền nâu đen ánh vàng siêu trầm cho vùng thinking/reasoning

  // Tool & Diff States — nền sâu & phân biệt rõ trạng thái
  toolPendingBg: '#262012', // Nền nâu vàng trầm khi tool đang chạy
  toolSuccessBg: '#1e2412', // Nền rêu úa siêu trầm khi tool thành công
  toolErrorBg: '#2e1810', // Nền đỏ lá khô tối (tách biệt hẳn khỏi borderMuted)
  toolTitle: '#dba032', // Tiêu đề tool vàng hổ phách
  toolOutput: '#756a4b', // Log đầu ra của tool giảm tương phản vừa đủ
  toolDiffAdded: '#9ea838', // Rêu vàng thu cho dòng thêm mới
  toolDiffRemoved: '#d9532f', // Đỏ lá phong cho dòng xóa

  // Bash / Terminal — blue cực thấp
  bashMode: '#e09a1e', // Vàng lá phong nhận diện chế độ shell
  bashSuccess: '#96a132', // Rêu vàng thu báo lệnh thực thi xong
};

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối phiên bản 4 — Mùa đông trầm ấm) — dịu mắt ngày & đêm
  Giảm độ bão hòa (muted saturation), tránh trắng tinh & xanh neon chói.
  Lấy cảm hứng từ đá phiến phủ sương, thông tuyết, bạc hà băng và ánh lửa ấm.
  Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
  Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
──────────────────────────────────────────────────────────────────────*/

export const DARK_COLORS_4: Record<string, string> = {
  // Foreground — sắc sương băng dịu nhẹ, phân tầng độ sáng rõ nét
  accent: '#5ea1bd', // Xanh băng sơn (Glacier blue) giảm bão hòa, điểm nhấn chính
  border: '#202933', // Viền đá phiến đêm trầm, thanh mảnh
  borderAccent: '#3d5870', // Viền xanh thép sương nổi bật khi focus / active
  borderMuted: '#161c24', // Viền chìm cho khối phụ
  success: '#5e9c82', // Xanh thông tuyết (Pine frost), dịu mắt & tách bạch
  error: '#cf6363', // Đỏ quả tầm xuân trầm (Muted winter berry), rõ nét không chói
  warning: '#d49b54', // Vàng ánh lửa lò sưởi ấm (Hearth amber)
  muted: '#5e6b78', // Xám sương mù cho thông tin phụ
  dim: '#434e59', // Xám đá lạnh tối cho metadata / timestamp
  text: '#b0bcc9', // Bạc tuyết trầm (Muted snow silver) — đọc lâu cực êm
  thinkingText: '#626f7d', // Xám khói lạnh dịu cho luồng suy nghĩ (stream + delta)

  // Markdown — phân tách rõ Heading vs Link vs Code theo sắc độ mùa đông
  mdHeading: '#73b3cf', // Xanh băng sáng dịu (Frost sky) cho tiêu đề
  mdLink: '#76a89e', // Xanh bạc hà sương (Frosted sage) tách biệt khỏi heading
  mdLinkUrl: '#525e6b', // URL xám đá trầm ẩn nhẹ
  mdCode: '#c9886b', // Cam đồng sưởi ấm (Warm hearth copper) nổi bật inline code
  mdCodeBlock: '#9ba8b5', // Sáng hơn thinkingText để đọc code rõ ràng cả ngày lẫn đêm
  mdCodeBlockBorder: '#202933',
  mdQuote: '#667380',
  mdQuoteBorder: '#384654',
  mdHr: '#202933',
  mdListBullet: '#5ea1bd',
  syntaxString: '#78ab8e', // Xanh lá thông phủ sương cho chuỗi ký tự trong code

  // Background — nền xanh đen đá phiến sâu tạo chiều sâu UI/UX
  selectedBg: '#23303d', // Nền xanh thép trầm khi chọn / hover
  searchMatchBg: '#324659', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#192129', // Khung tin nhắn user tách lớp nhẹ nhàng
  userMessageText: '#c4d0db', // Sáng hơn assistant 1 bậc để phân biệt rõ người hỏi
  assistantMessageBg: '', // Trong suốt hòa vào nền terminal/editor
  assistantMessageText: '#adb9c7', // Đồng bộ với text chính, không bị tối chìm
  customMessageBg: '#141a21', // Nền tin nhắn tùy chỉnh tối
  customMessageText: '#8c99a6',
  customMessageLabel: '#5ea1bd',
  reasoningBg: '#0f1318', // Nền xanh đen tuyết đêm siêu trầm cho vùng thinking/reasoning

  // Tool & Diff States — nền sâu & phân biệt rõ trạng thái
  toolPendingBg: '#182029', // Nền xám xanh trầm khi tool đang chạy
  toolSuccessBg: '#142420', // Nền xanh thông đêm siêu trầm khi tool thành công
  toolErrorBg: '#29181b', // Nền đỏ mận đông tối (tách biệt hẳn khỏi borderMuted)
  toolTitle: '#70abc4', // Tiêu đề tool xanh băng dịu
  toolOutput: '#5c6875', // Log đầu ra của tool giảm tương phản vừa đủ
  toolDiffAdded: '#78ab8e', // Xanh thông tuyết cho dòng thêm mới
  toolDiffRemoved: '#cf6363', // Đỏ quả tầm xuân cho dòng xóa

  // Bash / Terminal
  bashMode: '#5ea1bd', // Xanh băng nhận diện chế độ shell
  bashSuccess: '#5e9c82', // Xanh thông báo lệnh thực thi xong
};

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối phiên bản 5 — Mùa hè nhiệt đới trầm) — dịu mắt ngày & đêm
  Giảm độ bão hòa (muted saturation), tránh trắng tinh & neon gắt mắt.
  Lấy cảm hứng từ biển đêm nhiệt đới, lá cọ trầm, cát hoàng hôn và san hô dịu.
  Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
  Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
──────────────────────────────────────────────────────────────────────*/

export const DARK_COLORS_5: Record<string, string> = {
  // Foreground — sắc xanh ngọc trầm & cát ấm, phân tầng độ sáng rõ nét
  accent: '#4aa89c', // Xanh ngọc biển trầm (Muted tropical teal), điểm nhấn chính
  border: '#1c2b29', // Viền xanh rêu biển đêm trầm, thanh mảnh
  borderAccent: '#365c57', // Viền ngọc bích sẫm nổi bật khi focus / active
  borderMuted: '#131f1d', // Viền chìm cho khối phụ
  success: '#73ab5e', // Xanh lá cọ dịu (Palm leaf green), tách bạch không chói
  error: '#d96b5c', // Đỏ san hô trầm (Muted coral), rõ nét không gắt
  warning: '#dba44b', // Vàng nắng hoàng hôn ấm (Sunset amber)
  muted: '#5c706c', // Xám xanh rêu cho thông tin phụ
  dim: '#41524e', // Xám đá biển tối cho metadata / timestamp
  text: '#bdb8a4', // Cát biển ấm dịu (Warm sand) — đọc lâu cực êm cả ngày lẫn đêm
  thinkingText: '#60736e', // Xám xanh trầm dịu cho luồng suy nghĩ (stream + delta)

  // Markdown — phân tách rõ Heading vs Link vs Code theo sắc độ mùa hè
  mdHeading: '#5cbdb0', // Xanh ngọc sáng dịu (Lagoon teal) cho tiêu đề
  mdLink: '#8cb865', // Xanh mạ non dịu (Soft lime) tách biệt khỏi heading
  mdLinkUrl: '#4f635f', // URL xám rêu trầm ẩn nhẹ
  mdCode: '#db845e', // Cam đất nung hoàng hôn (Sunset terracotta) nổi bật inline code
  mdCodeBlock: '#a3a896', // Sáng hơn thinkingText để đọc code rõ ràng cả ngày lẫn đêm
  mdCodeBlockBorder: '#1c2b29',
  mdQuote: '#667874',
  mdQuoteBorder: '#334d48',
  mdHr: '#1c2b29',
  mdListBullet: '#4aa89c',
  syntaxString: '#82b366', // Xanh lá nhiệt đới dịu cho chuỗi ký tự trong code

  // Background — nền xanh đen biển đêm sâu tạo chiều sâu UI/UX
  selectedBg: '#203633', // Nền xanh ngọc sẫm khi chọn / hover
  searchMatchBg: '#2e4f4a', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#172422', // Khung tin nhắn user tách lớp nhẹ nhàng
  userMessageText: '#cfc9b4', // Sáng hơn assistant 1 bậc để phân biệt rõ người hỏi
  assistantMessageBg: '', // Trong suốt hòa vào nền terminal/editor
  assistantMessageText: '#bab5a0', // Đồng bộ với text chính, không bị tối chìm
  customMessageBg: '#121c1a', // Nền tin nhắn tùy chỉnh tối
  customMessageText: '#949988',
  customMessageLabel: '#4aa89c',
  reasoningBg: '#0d1413', // Nền xanh đen đại dương siêu trầm cho vùng thinking/reasoning

  // Tool & Diff States — nền sâu & phân biệt rõ trạng thái
  toolPendingBg: '#162422', // Nền xanh biển trầm khi tool đang chạy
  toolSuccessBg: '#152619', // Nền rừng đêm siêu trầm khi tool thành công
  toolErrorBg: '#2b1917', // Nền đỏ san hô tối (tách biệt hẳn khỏi borderMuted)
  toolTitle: '#5cb5a9', // Tiêu đề tool xanh ngọc dịu
  toolOutput: '#5a6e6a', // Log đầu ra của tool giảm tương phản vừa đủ
  toolDiffAdded: '#82b366', // Xanh lá cọ cho dòng thêm mới
  toolDiffRemoved: '#d96b5c', // Đỏ san hô cho dòng xóa

  // Bash / Terminal
  bashMode: '#4aa89c', // Xanh ngọc nhận diện chế độ shell
  bashSuccess: '#73ab5e', // Xanh lá cọ báo lệnh thực thi xong
};

/*──────────────────────────────────────────────────────────────────────
  Built-in Theme (màu tối phiên bản 6 — Mùa xuân chồi non) — dịu mắt ngày & đêm
  Giảm độ bão hòa (muted saturation), tránh trắng tinh & xanh neon gắt mắt.
  Lấy cảm hứng từ chồi non buổi sớm, hoa đào phấn trầm, nắng xuân và gỗ non.
  Thang độ sáng chuẩn: Reasoning < CodeBlock < Assistant < User < Heading/Accent.
  Ưu tiên dịu mắt cho stream reasoning (thinkingText, reasoningBg)
──────────────────────────────────────────────────────────────────────*/

export const DARK_COLORS_6: Record<string, string> = {
  // Foreground — sắc chồi non & hoa đào trầm, phân tầng độ sáng rõ nét
  accent: '#78b068', // Xanh chồi non trầm (Muted spring sprout), điểm nhấn chính
  border: '#222b1e', // Viền rêu non đêm trầm, thanh mảnh
  borderAccent: '#455c3c', // Viền lá non sẫm nổi bật khi focus / active
  borderMuted: '#171f15', // Viền chìm cho khối phụ
  success: '#6ca86a', // Xanh lá non dịu (Soft leaf green), tách bạch không chói
  error: '#cf6d72', // Hồng đào sẫm trầm (Muted cherry blossom), rõ nét không gắt
  warning: '#d6a554', // Vàng nắng xuân ấm (Warm spring sun)
  muted: '#667360', // Xám xanh rêu non cho thông tin phụ
  dim: '#495444', // Xám cành non tối cho metadata / timestamp
  text: '#c2bfa8', // Ngà nắng xuân dịu (Warm ivory) — đọc lâu cực êm cả ngày lẫn đêm
  thinkingText: '#697563', // Xám rêu trầm dịu cho luồng suy nghĩ (stream + delta)

  // Markdown — phân tách rõ Heading vs Link vs Code theo sắc độ mùa xuân
  mdHeading: '#8cc47a', // Xanh mầm non sáng dịu (Fresh bud) cho tiêu đề
  mdLink: '#cf8289', // Hồng cánh đào trầm (Dusty sakura) tách biệt khỏi heading
  mdLinkUrl: '#576351', // URL xám rêu trầm ẩn nhẹ
  mdCode: '#d48c68', // Cam đào ấm (Warm peach) nổi bật inline code
  mdCodeBlock: '#a8a894', // Sáng hơn thinkingText để đọc code rõ ràng cả ngày lẫn đêm
  mdCodeBlockBorder: '#222b1e',
  mdQuote: '#6d7a67',
  mdQuoteBorder: '#3e5236',
  mdHr: '#222b1e',
  mdListBullet: '#78b068',
  syntaxString: '#87b86c', // Xanh lá non dịu cho chuỗi ký tự trong code

  // Background — nền xanh rêu rừng đêm sâu tạo chiều sâu UI/UX
  selectedBg: '#263621', // Nền xanh lá sẫm khi chọn / hover
  searchMatchBg: '#384f30', // Nền highlight kết quả tìm kiếm
  userMessageBg: '#1c2419', // Khung tin nhắn user tách lớp nhẹ nhàng
  userMessageText: '#d4d0b8', // Sáng hơn assistant 1 bậc để phân biệt rõ người hỏi
  assistantMessageBg: '', // Trong suốt hòa vào nền terminal/editor
  assistantMessageText: '#bfbc9f', // Đồng bộ với text chính, không bị tối chìm
  customMessageBg: '#161c13', // Nền tin nhắn tùy chỉnh tối
  customMessageText: '#999985',
  customMessageLabel: '#78b068',
  reasoningBg: '#10140e', // Nền xanh đen rừng sớm siêu trầm cho vùng thinking/reasoning

  // Tool & Diff States — nền sâu & phân biệt rõ trạng thái
  toolPendingBg: '#1b2418', // Nền rêu non trầm khi tool đang chạy
  toolSuccessBg: '#172617', // Nền vườn xuân đêm siêu trầm khi tool thành công
  toolErrorBg: '#2b191c', // Nền hồng mận tối (tách biệt hẳn khỏi borderMuted)
  toolTitle: '#86bd75', // Tiêu đề tool xanh chồi non dịu
  toolOutput: '#63705d', // Log đầu ra của tool giảm tương phản vừa đủ
  toolDiffAdded: '#87b86c', // Xanh lá non cho dòng thêm mới
  toolDiffRemoved: '#cf6d72', // Hồng đào sẫm cho dòng xóa

  // Bash / Terminal
  bashMode: '#78b068', // Xanh chồi non nhận diện chế độ shell
  bashSuccess: '#6ca86a', // Xanh lá non báo lệnh thực thi xong
};
