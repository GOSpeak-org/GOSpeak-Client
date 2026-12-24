export const MIN_SPLIT_WIDTH = 333;
export const MAX_SPLIT_WIDTH = 525;

export const clampSplitWidth = (w: number) =>
	Math.max(MIN_SPLIT_WIDTH, Math.min(MAX_SPLIT_WIDTH, w));
