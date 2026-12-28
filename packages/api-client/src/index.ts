/** 包门面：跨领域复用的公共面。领域接口按子路径引入（`@gospeak/api-client/room`）。 */
export {
	APIClient,
	type Result,
	default as apiClient,
	shouldSkipLoginRedirect,
} from "./apiClient";
export {
	isAuthFailure,
	readSessionExpiry,
	recordSessionExpiry,
	refreshSession,
} from "./authTransport";
export {
	apiErrorCode,
	apiErrorMessage,
	backendMessage,
	unreachableMessage,
} from "./errors/apiError";
export {
	isForbiddenError,
	isRoomPasswordError,
	localizedApiMessage,
} from "./errors/messages";
export type { MessageListResult } from "./message";
export { type ApiErrorNotifier, setApiErrorNotifier } from "./notify";
export {
	COLD_START_SNAPSHOT_KEY,
	SESSION_EXPIRES_KEY,
	USER_STORAGE_KEY,
	clearSessionCache,
} from "./sessionCache";
