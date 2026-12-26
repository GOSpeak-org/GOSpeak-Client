const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUID2_RE = /^[a-z][a-z0-9]{7,31}$/;

/**
 * 域 UUID 只接受服务端确实会下发的两种形态：
 * - cuid2：服务端 model.Domain 生成（默认 24 位，小写字母开头）；
 * - 旧数据的标准 UUID：迁移前的历史链接仍可能带这种格式。
 */
export function isValidDomainUUID(value: string): boolean {
	return UUID_RE.test(value) || CUID2_RE.test(value);
}

/**
 * 从 /manage/domains/<uuid> 提取路径参数；不匹配返回空串。
 * 仅做路径解析，与原来的 Route.useParams() 行为等价，不做 UUID 格式校验。
 */
export function domainUUIDFromManagePath(pathname: string): string {
	return /^\/manage\/domains\/([^/]+)\/?$/.exec(pathname)?.[1] ?? "";
}
