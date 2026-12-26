/** 桌面卡片标题栏统一高度：44px + 1px 下边框，保证各列卡片下边线齐平。 */
export const CARD_HEADER_HEIGHT = 44;

/** 卡片折叠后只留标题栏：44px 标题栏 + 卡片上下各 1px 边框。 */
export const COLLAPSED_CARD_HEIGHT = CARD_HEADER_HEIGHT + 2;

/** 所有桌面卡片标题栏共用的高度、下边框与标题字号；左右内边距由调用方按内容指定。 */
export const cardHeaderClass =
	"border-border flex h-11 shrink-0 items-center border-b text-sm font-semibold";
