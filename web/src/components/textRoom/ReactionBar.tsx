import { reactMessage } from "@gospeak/api-client/message";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** reactions 的形状是 emoji -> userId[]，计数即该 emoji 下的用户数。 */
function countReaction(
	reactions: Record<string, string[]> | undefined,
	emoji: string,
): number {
	return reactions?.[emoji]?.length ?? 0;
}

interface ReactionBarProps {
	roomUuid: string;
	messageUuid: string;
}

export default function ReactionBar({
	roomUuid,
	messageUuid,
}: ReactionBarProps) {
	const reactions = useTextRoomStore((s) => s.reactions[messageUuid]);

	async function handleReact(emoji: string) {
		try {
			await reactMessage(roomUuid, messageUuid, emoji);
		} catch (error) {
			toastActionError(error, t("回应发送失败"));
		}
	}

	return (
		<div className="flex items-center gap-0.5">
			{EMOJIS.map((emoji) => {
				const count = countReaction(reactions, emoji);
				return (
					<button
						key={emoji}
						type="button"
						className="hover:bg-muted inline-flex h-[22px] min-w-[22px] cursor-pointer items-center justify-center rounded-sm p-0 text-sm leading-none transition-colors"
						onClick={() => handleReact(emoji)}
						title={
							count > 0
								? t("{{emoji}} · {{count}} 人回应", {
										emoji: emoji,
										count: count,
									})
								: emoji
						}
					>
						{emoji}
						{count > 0 && (
							<span
								data-testid={`reaction-count-${emoji}`}
								className="text-muted-foreground ml-0.5 text-2xs tabular-nums"
							>
								{count}
							</span>
						)}
					</button>
				);
			})}
		</div>
	);
}
