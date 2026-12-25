import { Button } from "@gospeak/components";
import {
	DndContext,
	DragOverlay,
	PointerSensor,
	closestCenter,
	useSensor,
	useSensors,
	type DragEndEvent,
	type DragStartEvent,
} from "@dnd-kit/core";
import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import clsx from "clsx";
import { Fragment, useState } from "react";
import { GripVertical, Hash, Lock, Mic, Plus, Trash2 } from "lucide-react";
import type { RoomInfo } from "@gospeak/realtime/types";
import { t } from "@gospeak/i18n";

export type EditBlock = {
	uuid: string;
	name: string;
	rooms: RoomInfo[];
};

const UNGROUPED = "__ungrouped__";

type ActiveDrag =
	| { type: "room"; room: RoomInfo }
	| { type: "block"; block: EditBlock };

function AddGroupRow({ onAdd }: { onAdd: () => void }) {
	return (
		<button
			type="button"
			onClick={onAdd}
			aria-label={t("新建分组")}
			className="border-border text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex w-full items-center justify-center gap-1 rounded-md border border-dashed px-2 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
		>
			<Plus size={14} />
			{t("新建分组")}
		</button>
	);
}

function RoomRowContent({ room }: { room: RoomInfo }) {
	return (
		<>
			<span className="flex min-w-0 flex-1 items-center gap-2">
				<span className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-md">
					{room.type === "text" ? <Hash size={14} /> : <Mic size={14} />}
				</span>
				<span className="min-w-0 flex-1 truncate text-left text-xs leading-none font-semibold">
					{room.name}
				</span>
				{room.has_password && (
					<span className="text-faint-foreground shrink-0">
						<Lock size={14} />
					</span>
				)}
			</span>
			{room.type !== "text" && (
				<span className="text-muted-foreground shrink-0 text-2xs tabular-nums">
					{room.count} / {room.limit}
				</span>
			)}
		</>
	);
}

function BlockRowContent({ block }: { block: EditBlock }) {
	return (
		<>
			<GripVertical size={12} />
			<span className="min-w-0 flex-1 truncate text-xs font-semibold">
				{block.name}
			</span>
			<span className="text-muted-foreground text-xs">
				{block.rooms.length}
			</span>
		</>
	);
}

function SortableBlock({
	block,
	children,
	onRename,
	onDelete,
}: {
	block: EditBlock;
	children: React.ReactNode;
	onRename: (name: string) => void;
	onDelete: () => void;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: `block:${block.uuid}` });
	const isUngrouped = block.uuid === UNGROUPED;
	return (
		<div
			ref={setNodeRef}
			style={{
				transform: transform
					? `translate3d(${transform.x}px, ${transform.y}px, 0)`
					: undefined,
				transition,
			}}
			className={clsx("flex flex-col", isDragging && "bg-selected")}
		>
			<div className="bg-muted flex items-center gap-1.5 rounded-md px-1.5 py-1">
				<button
					type="button"
					aria-label={t("拖拽排序分组 {{p0}}", { p0: block.name })}
					className="text-faint-foreground hover:text-foreground flex size-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm"
					{...attributes}
					{...listeners}
				>
					<GripVertical size={14} />
				</button>
				{isUngrouped ? (
					<span className="min-w-0 flex-1 truncate text-xs font-semibold">
						{block.name}
					</span>
				) : (
					<input
						type="text"
						value={block.name}
						aria-label={t("分组名称")}
						placeholder={t("分组名称")}
						onChange={(event) => onRename(event.target.value)}
						className="text-foreground placeholder:text-faint-foreground focus-visible:ring-ring min-w-0 flex-1 rounded-sm bg-transparent px-1 py-0.5 text-xs font-semibold outline-none focus-visible:ring-2"
					/>
				)}
				<span className="text-faint-foreground shrink-0 text-2xs tabular-nums">
					{block.rooms.length}
				</span>
				{!isUngrouped && (
					<button
						type="button"
						aria-label={`${t("删除分组")} ${block.name}`}
						onClick={onDelete}
						className="text-faint-foreground hover:bg-selected hover:text-destructive flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors"
					>
						<Trash2 size={14} />
					</button>
				)}
			</div>
			{children}
		</div>
	);
}

function SortableRoom({ room }: { room: RoomInfo }) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: `room:${room.uuid}` });
	return (
		<div
			ref={setNodeRef}
			style={{
				transform: transform
					? `translate3d(${transform.x}px, ${transform.y}px, 0)`
					: undefined,
				transition,
			}}
			className={clsx(
				"flex w-full min-w-0 items-center",
				isDragging && "bg-selected",
			)}
		>
			<div
				{...attributes}
				{...listeners}
				className="hover:bg-muted flex w-full min-w-0 cursor-grab touch-manipulation items-center justify-between gap-1.5 rounded-md px-1.5 py-1.5 text-xs transition-colors active:cursor-grabbing"
			>
				<GripVertical size={12} className="text-faint-foreground shrink-0" />
				<RoomRowContent room={room} />
			</div>
		</div>
	);
}

export default function RoomLayoutEditList({
	blocks,
	onChange,
	onSave,
	saving,
}: {
	blocks: EditBlock[];
	onChange: (blocks: EditBlock[]) => void;
	onSave: () => void;
	saving: boolean;
}) {
	const sensors = useSensors(useSensor(PointerSensor));
	const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);

	const nextGroupName = () => {
		const taken = new Set(blocks.map((b) => b.name));
		if (!taken.has(t("新分组"))) return t("新分组");
		let index = 2;
		while (taken.has(t("新分组 {{index}}", { index: index }))) index += 1;
		return t("新分组 {{index}}", { index: index });
	};

	const addGroup = () => {
		const block: EditBlock = {
			uuid:
				typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
					? crypto.randomUUID()
					: `new-${Date.now()}-${Math.random().toString(36).slice(2)}`,
			name: nextGroupName(),
			rooms: [],
		};
		onChange([block, ...blocks]);
	};

	const renameBlock = (uuid: string, name: string) => {
		onChange(blocks.map((b) => (b.uuid === uuid ? { ...b, name } : b)));
	};

	// 删除分组时把组内房间挪到「未分组」，不丢房间
	const deleteBlock = (uuid: string) => {
		const target = blocks.find((b) => b.uuid === uuid);
		if (!target) return;
		const rest = blocks.filter((b) => b.uuid !== uuid);
		const ungroupedIndex = rest.findIndex((b) => b.uuid === UNGROUPED);
		if (ungroupedIndex >= 0) {
			rest[ungroupedIndex] = {
				...rest[ungroupedIndex],
				rooms: [...rest[ungroupedIndex].rooms, ...target.rooms],
			};
		} else if (target.rooms.length > 0) {
			rest.push({ uuid: UNGROUPED, name: t("未分组"), rooms: target.rooms });
		}
		onChange(rest);
	};

	const handleDragStart = ({ active }: DragStartEvent) => {
		const id = String(active.id);
		if (id.startsWith("room:")) {
			const uuid = id.slice(5);
			for (const block of blocks) {
				const room = block.rooms.find((r) => r.uuid === uuid);
				if (room) {
					setActiveDrag({ type: "room", room });
					return;
				}
			}
		}
		if (id.startsWith("block:")) {
			const uuid = id.slice(6);
			const block = blocks.find((b) => b.uuid === uuid);
			if (block) setActiveDrag({ type: "block", block });
		}
	};

	const onDragEnd = (event: DragEndEvent) => {
		setActiveDrag(null);
		if (!event.over || event.active.id === event.over.id) return;
		const activeId = String(event.active.id);
		const overId = String(event.over.id);
		const next = blocks.map((b) => ({ ...b, rooms: [...b.rooms] }));
		const findRoomBlock = (uuid: string) =>
			next.findIndex((b) => b.rooms.some((r) => r.uuid === uuid));
		if (activeId.startsWith("block:") && overId.startsWith("block:")) {
			const from = next.findIndex((b) => `block:${b.uuid}` === activeId);
			const to = next.findIndex((b) => `block:${b.uuid}` === overId);
			if (from < 0 || to < 0) return;
			const [moved] = next.splice(from, 1);
			next.splice(to, 0, moved);
			onChange(next);
			return;
		}
		if (activeId.startsWith("room:") && overId.startsWith("room:")) {
			const roomUUID = activeId.slice(5);
			const overUUID = overId.slice(5);
			const from = findRoomBlock(roomUUID);
			const to = findRoomBlock(overUUID);
			if (from < 0 || to < 0) return;
			const idx = next[from].rooms.findIndex((r) => r.uuid === roomUUID);
			const [room] = next[from].rooms.splice(idx, 1);
			const at = next[to].rooms.findIndex((r) => r.uuid === overUUID);
			next[to].rooms.splice(at < 0 ? next[to].rooms.length : at, 0, room);
			onChange(next);
			return;
		}
		if (activeId.startsWith("room:") && overId.startsWith("block:")) {
			const roomUUID = activeId.slice(5);
			const from = findRoomBlock(roomUUID);
			const to = next.findIndex((b) => `block:${b.uuid}` === overId);
			if (from < 0 || to < 0 || from === to) return;
			const idx = next[from].rooms.findIndex((r) => r.uuid === roomUUID);
			const [room] = next[from].rooms.splice(idx, 1);
			next[to].rooms.push(room);
			onChange(next);
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<DndContext
				sensors={sensors}
				collisionDetection={closestCenter}
				onDragStart={handleDragStart}
				onDragCancel={() => setActiveDrag(null)}
				onDragEnd={onDragEnd}
			>
				<SortableContext
					items={blocks.map((b) => `block:${b.uuid}`)}
					strategy={verticalListSortingStrategy}
				>
					<AddGroupRow onAdd={addGroup} />
					{blocks.map((block, index) => (
						<Fragment key={block.uuid}>
							{block.uuid === UNGROUPED && index > 0 && (
								<div className="bg-border my-1 h-px w-full shrink-0" />
							)}
							<SortableBlock
								block={block}
								onRename={(name) => renameBlock(block.uuid, name)}
								onDelete={() => deleteBlock(block.uuid)}
							>
								<SortableContext
									items={block.rooms.map((r) => `room:${r.uuid}`)}
									strategy={verticalListSortingStrategy}
								>
									{block.rooms.map((room) => (
										<SortableRoom key={room.uuid} room={room} />
									))}
								</SortableContext>
							</SortableBlock>
							{block.uuid === UNGROUPED && index < blocks.length - 1 && (
								<div className="bg-border my-1 h-px w-full shrink-0" />
							)}
						</Fragment>
					))}
				</SortableContext>
				<DragOverlay dropAnimation={null}>
					{activeDrag?.type === "room" ? (
						<div className="bg-popover text-popover-foreground border-border flex w-60 items-center justify-between gap-1.5 rounded-md border px-1.5 py-1.5 text-xs shadow-xl">
							<RoomRowContent room={activeDrag.room} />
						</div>
					) : activeDrag?.type === "block" ? (
						<div className="bg-popover text-muted-foreground border-border flex w-60 items-center gap-1.5 rounded-md border px-1.5 py-1 shadow-xl">
							<BlockRowContent block={activeDrag.block} />
						</div>
					) : null}
				</DragOverlay>
			</DndContext>
			<Button type="button" size="xs" disabled={saving} onClick={onSave}>
				{t("保存布局")}
			</Button>
		</div>
	);
}
