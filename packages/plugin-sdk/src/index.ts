import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

export interface PluginPage {
	routePath: string;
	mode: string;
	entryUrl: string;
}

export interface CreatePluginOptions {
	pluginId: string;
	name: string;
	version: string;
	hookTypes?: string[];
	pages?: PluginPage[];
	onEvent: (event: string, payload: unknown) => void;
}

export interface PluginUser {
	userUuid: string;
	username: string;
	displayName: string;
}

export interface PluginRoom {
	roomUuid: string;
	name: string;
}

export interface MuteUserInput {
	userUuid: string;
	roomUuid: string;
	reason: string;
	requestId?: string;
}

export interface CreateRoomInput {
	domainUuid: string;
	name: string;
	reason: string;
	requestId?: string;
}

export type EventHandler = (payload: unknown) => void;

export interface PluginApi {
	getUser(userUuid: string): Promise<PluginUser>;
	listRooms(domainUuid: string): Promise<PluginRoom[]>;
	muteUser(input: MuteUserInput): Promise<boolean>;
	createRoom(input: CreateRoomInput): Promise<string>;
}

export interface Plugin {
	pluginId: string;
	hookEndpoint: string;
	api: PluginApi;
	on(event: string, handler: EventHandler): void;
	config: { get(): Promise<Record<string, unknown>> };
	kv: {
		save(key: string, value: unknown, reason?: string): Promise<void>;
		load<T = unknown>(key: string): Promise<T | undefined>;
	};
	reportError(message: string, details?: unknown): Promise<void>;
	close(): Promise<void>;
}

/**
 * proto-loader 产出的客户端是运行时动态结构，这里只声明 SDK 实际调用的
 * 一元方法；响应体由各调用点通过 `unary<T>` 的泛型收窄，回调本身保持
 * unknown，避免把动态 proto 类型泄进公开 SDK 边界。
 */
type GrpcUnaryCall = (
	request: Record<string, unknown>,
	callback: (err: Error | null, response: unknown) => void,
) => void;

interface GrpcClient {
	Register: GrpcUnaryCall;
	GetUser: GrpcUnaryCall;
	ListRooms: GrpcUnaryCall;
	MuteUser: GrpcUnaryCall;
	CreateRoom: GrpcUnaryCall;
	GetConfig: GrpcUnaryCall;
	KVSave: GrpcUnaryCall;
	KVLoad: GrpcUnaryCall;
	ReportError: GrpcUnaryCall;
	close(): void;
}

type GrpcUnaryMethod = Exclude<keyof GrpcClient, "close">;

interface RegisterResponse {
	api_endpoint?: string;
	confirmed_pages?: string[];
}

interface GetUserResponse {
	user_uuid: string;
	username: string;
	display_name: string;
}

interface ListRoomsResponse {
	rooms?: Array<{ room_uuid: string; name: string }>;
}

interface MuteUserResponse {
	ok: boolean;
}

interface CreateRoomResponse {
	room_uuid: string;
}

interface GetConfigResponse {
	config_json: string;
}

interface KVLoadResponse {
	value_json: string;
	found: boolean;
}

interface HandleEventRequest {
	plugin_id: string;
	event_type: string;
	payload_json: string;
	request_id: string;
}

type HandleEventResponse = Record<string, never>;

interface PluginHookServiceDefinition {
	service: grpc.ServiceDefinition;
}

/** plugin.proto 生成的包结构（仅声明 SDK 使用的服务）。 */
interface PluginPackage {
	gospeak: {
		plugin: {
			v1: {
				RegistrationService: grpc.ServiceClientConstructor;
				PluginAPIService: grpc.ServiceClientConstructor;
				PluginHookService: PluginHookServiceDefinition;
			};
		};
	};
}

const here = dirname(fileURLToPath(import.meta.url));
const protoPath = resolve(here, "../proto/plugin.proto");

function loadProto(): PluginPackage {
	const definition = protoLoader.loadSync(protoPath, {
		keepCase: true,
		longs: String,
		enums: String,
		defaults: true,
		oneofs: true,
	});
	// loadPackageDefinition 返回通用 GrpcObject，结构由 proto 约定保证；
	// 这是 SDK 内唯一一处动态加载边界，收窄为 PluginPackage 后再使用。
	return grpc.loadPackageDefinition(definition) as unknown as PluginPackage;
}

function readEndpoint(): string {
	const credentialPath = process.env.GOSPEAK_PLUGIN_CREDENTIAL;
	if (!credentialPath) {
		throw new Error(
			"GOSPEAK_PLUGIN_CREDENTIAL is not set; plugin SDK requires the host credential file",
		);
	}
	const content = readFileSync(credentialPath, "utf8").trim();
	const match = /^127\.0\.0\.1:(\d+)$/.exec(content);
	if (!match) {
		throw new Error(
			"invalid GOSPEAK_PLUGIN_CREDENTIAL content; expected 127.0.0.1:<port>",
		);
	}
	return content;
}

function unary<T>(
	client: GrpcClient,
	method: GrpcUnaryMethod,
	request: Record<string, unknown>,
): Promise<T> {
	return new Promise<T>((resolveUnary, reject) => {
		client[method](request, (err, response) => {
			if (err) reject(err);
			else resolveUnary(response as T);
		});
	});
}

export async function createPlugin(
	options: CreatePluginOptions,
): Promise<Plugin> {
	const endpoint = readEndpoint();
	const proto = loadProto();
	const registration = new proto.gospeak.plugin.v1.RegistrationService(
		endpoint,
		grpc.credentials.createInsecure(),
	) as unknown as GrpcClient;
	const handlers = new Map<string, EventHandler[]>();
	const eventService: grpc.ServiceDefinition =
		proto.gospeak.plugin.v1.PluginHookService.service;
	const hookServer = new grpc.Server();
	hookServer.addService(eventService, {
		HandleEvent: (
			call: grpc.ServerUnaryCall<HandleEventRequest, HandleEventResponse>,
			callback: grpc.sendUnaryData<HandleEventResponse>,
		) => {
			const event = call.request.event_type;
			let payload: unknown = null;
			try {
				payload = JSON.parse(call.request.payload_json || "null");
			} catch {
				payload = call.request.payload_json;
			}
			options.onEvent(event, payload);
			for (const handler of handlers.get(event) ?? []) handler(payload);
			callback(null, {} as HandleEventResponse);
		},
	});
	const hookPort = await new Promise<number>((resolveBind, rejectBind) => {
		hookServer.bindAsync(
			"127.0.0.1:0",
			grpc.ServerCredentials.createInsecure(),
			(err, port) => {
				if (err) rejectBind(err);
				else resolveBind(port);
			},
		);
	});

	let apiClient: GrpcClient;
	try {
		const resp = await unary<RegisterResponse>(registration, "Register", {
			plugin_id: options.pluginId,
			name: options.name,
			version: options.version,
			hook_types: options.hookTypes ?? [],
			hook_endpoint: `127.0.0.1:${hookPort}`,
			pages: (options.pages ?? []).map((page) => ({
				route_path: page.routePath,
				mode: page.mode,
				entry_url: page.entryUrl,
			})),
		});
		if (!resp.api_endpoint) {
			throw new Error("host Register response is missing api_endpoint");
		}
		apiClient = new proto.gospeak.plugin.v1.PluginAPIService(
			resp.api_endpoint,
			grpc.credentials.createInsecure(),
		) as unknown as GrpcClient;
	} catch (err) {
		await new Promise<void>((resolveClose) =>
			hookServer.tryShutdown(() => resolveClose()),
		);
		throw err;
	}

	return {
		pluginId: options.pluginId,
		hookEndpoint: `127.0.0.1:${hookPort}`,
		api: {
			async getUser(userUuid) {
				const response = await unary<GetUserResponse>(apiClient, "GetUser", {
					user_uuid: userUuid,
				});
				return {
					userUuid: response.user_uuid,
					username: response.username,
					displayName: response.display_name,
				};
			},
			async listRooms(domainUuid) {
				const response = await unary<ListRoomsResponse>(
					apiClient,
					"ListRooms",
					{
						domain_uuid: domainUuid,
					},
				);
				return (response.rooms ?? []).map((room) => ({
					roomUuid: room.room_uuid,
					name: room.name,
				}));
			},
			async muteUser(input) {
				const response = await unary<MuteUserResponse>(apiClient, "MuteUser", {
					user_uuid: input.userUuid,
					room_uuid: input.roomUuid,
					reason: input.reason,
					request_id: input.requestId ?? randomUUID(),
				});
				return response.ok;
			},
			async createRoom(input) {
				const response = await unary<CreateRoomResponse>(
					apiClient,
					"CreateRoom",
					{
						domain_uuid: input.domainUuid,
						name: input.name,
						reason: input.reason,
						request_id: input.requestId ?? randomUUID(),
					},
				);
				return response.room_uuid;
			},
		},
		on(event, handler) {
			const list = handlers.get(event) ?? [];
			list.push(handler);
			handlers.set(event, list);
		},
		config: {
			async get() {
				const response = await unary<GetConfigResponse>(
					apiClient,
					"GetConfig",
					{
						plugin_id: options.pluginId,
					},
				);
				return JSON.parse(response.config_json || "{}");
			},
		},
		kv: {
			async save(key, value, reason) {
				await unary(apiClient, "KVSave", {
					plugin_id: options.pluginId,
					key,
					value_json: JSON.stringify(value ?? null),
					reason: reason ?? "plugin sdk kv save",
					request_id: randomUUID(),
				});
			},
			async load<T>(key: string) {
				const response = await unary<KVLoadResponse>(apiClient, "KVLoad", {
					plugin_id: options.pluginId,
					key,
				});
				return response.found
					? (JSON.parse(response.value_json) as T)
					: undefined;
			},
		},
		async reportError(message, details) {
			await unary(apiClient, "ReportError", {
				plugin_id: options.pluginId,
				message,
				details_json: JSON.stringify(details ?? null),
				request_id: randomUUID(),
			});
		},
		async close() {
			registration.close();
			apiClient.close();
			await new Promise<void>((resolveClose, rejectClose) =>
				hookServer.tryShutdown((err) =>
					err ? rejectClose(err) : resolveClose(),
				),
			);
		},
	};
}
