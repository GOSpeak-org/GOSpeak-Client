/**
 * 房间响应的房间号 / 代次过期守卫。
 *
 * 切房会同时改 textRoom 并 bumpGeneration，因此「房间号 + 代次」任一变化
 * 都说明这是上一次房间在 await 途中的迟到响应：
 * 不得写进当前列表、错误态或 loading。
 *
 * 用工厂注入只读快照源，使 isStale(room, generation) 本身保持纯函数：
 * 入参只有调用点捕获的房间号与代次，读取注入的快照，不写任何状态。
 */
export interface StalenessSource {
	getRoom: () => string | null;
	getGeneration: () => number;
}

export type IsStale = (room: string | null, generation: number) => boolean;

/** 构造供所有异步路径复用的 isStale(room, generation)。 */
export function createIsStale(source: StalenessSource): IsStale {
	return (room, generation) =>
		source.getRoom() !== room || source.getGeneration() !== generation;
}
