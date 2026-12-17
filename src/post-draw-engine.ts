/*
 * 币安广场帖子抽奖助手 · 链接解析、评论筛选漏斗、真随机抽样与公示校验核心 (Binance Square Post Draw Engine)
 * Author: 芊羽Wing (https://bnb.fm | https://qianyuwing.com)
 * Copyright (c) 2026 芊羽Wing. All Rights Reserved.
 * Source-Available for Security & Fairness Audit Only — 未经授权禁止复制、修改、二次分发或商业使用。
 */

import { POST_DRAW_AUTHOR_META, randomInt, sampleWithoutReplacement } from './lottery-core.ts';

export const POST_DRAW_CORE_SIGNATURE = `${POST_DRAW_AUTHOR_META.author} | ${POST_DRAW_AUTHOR_META.site} | ${POST_DRAW_AUTHOR_META.home}`;

export const POST_DRAW_MAX_REPLIES = 500;
export const POST_DRAW_PAGE_SIZE = 20;
export const POST_DRAW_MAX_PAGES = POST_DRAW_MAX_REPLIES / POST_DRAW_PAGE_SIZE; // 25
export const POST_DRAW_SNAPSHOT_TTL_DAYS = 15;

export type PostKeywordMode = 'none' | 'any' | 'all' | 'exact';
export type PostDedupeKeep = 'earliest' | 'latest';
export type PostDrawAnimationStyle = 'wheel' | 'csgo' | 'grid' | 'capsule' | 'instant';

export interface SquarePostMeta {
	postId: string;
	title: string;
	bodyPreview: string;
	authorSquareUid: string;
	authorName: string;
	authorUsername: string;
	authorAvatar: string;
	createTime: number;
	replyCount: number;
	likeCount: number;
	shareCount: number;
	viewCount: number;
	webLink: string;
}

export interface SquarePostReply {
	id: string;
	squareUid: string;
	displayName: string;
	username: string;
	avatar: string;
	content: string;
	createTime: number;
	webLink: string;
}

export interface PostDrawFilterConfig {
	keywordMode: PostKeywordMode;
	keywordsText: string;
	excludeKeywordsText: string;
	startTimeMs: number | null;
	endTimeMs: number | null;
	dedupeByUser: boolean;
	dedupeKeep: PostDedupeKeep;
	excludeAuthor: boolean;
	minLength: number;
}

export interface PostDrawFilterStats {
	totalRaw: number;
	excludedAuthorCount: number;
	excludedTimeCount: number;
	excludedKeywordCount: number;
	excludedMinLengthCount: number;
	excludedDuplicateCount: number;
	excludedManualCount: number;
	eligibleCount: number;
}

export interface PostDrawPrize {
	id: string;
	name: string;
	count: number;
}

export interface PostDrawWinner {
	replyId: string;
	squareUid: string;
	displayName: string;
	username: string;
	avatar: string;
	content: string;
	createTime: number;
	webLink: string;
	profileUrl: string;
}

export interface PostDrawPrizeResult {
	prizeId: string;
	prizeName: string;
	targetCount: number;
	drawnAt: number;
	winners: PostDrawWinner[];
}

export interface PostDrawSnapshotPayload {
	version: 1;
	algorithm: 'webcrypto-partial-fisher-yates-v1';
	drawnAt: number;
	post: {
		postId: string;
		title: string;
		bodyPreview: string;
		authorName: string;
		authorUsername: string;
		authorAvatar: string;
		createTime: number;
		replyCount: number;
		webLink: string;
	};
	filter: {
		keywordMode: PostKeywordMode;
		keywords: string[];
		excludeKeywords: string[];
		startTimeMs: number | null;
		endTimeMs: number | null;
		dedupeByUser: boolean;
		dedupeKeep: PostDedupeKeep;
		excludeAuthor: boolean;
		minLength: number;
	};
	stats: {
		collectedCount: number;
		eligibleCount: number;
		cappedAt500: boolean;
	};
	poolFingerprint: string;
	prizes: PostDrawPrizeResult[];
}

const POST_ID_RE = /^\d{6,24}$/;
export const ALLOWED_SQUARE_HOST_RE =
	/^(?:[a-z0-9-]+\.)*(?:binance\.(?:com|info|me|zh|cc|us|org)|bsmkweb\.(?:net|cc|biz)|bmwweb\.(?:biz|academy|cc)|marketwebb\.(?:ac|biz|cc|com|net)|maxweb\.(?:cc|ac|biz)|suitechsui\.(?:cc|red|io|net|org))$/i;

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"'「」『』【】（）()，。！？、；：]+/gi;
const NON_POST_SEGMENTS = new Set(['profile', 'cpro', 'user', 'hashtag', 'topic', 'audio', 'live']);

/**
 * 从原始输入或整段 App 分享文案中提取第一个允许的币安域名 URL。
 */
export function extractBinanceShareUrl(raw: string): string {
	const trimmed = String(raw ?? '').trim();
	if (!trimmed) return '';
	const candidates = [trimmed, ...(trimmed.match(URL_IN_TEXT_RE) ?? [])];
	for (const candidate of candidates) {
		const cleaned = candidate.replace(/[.,!?;:，。！？；：）)\]}]+$/u, '');
		try {
			const u = new URL(cleaned);
			if (
				(u.protocol === 'https:' || u.protocol === 'http:') &&
				ALLOWED_SQUARE_HOST_RE.test(u.hostname)
			) {
				return u.href;
			}
		} catch {
			// continue scanning
		}
	}
	return '';
}

function parsePostIdFromBinanceUrl(url: URL): string {
	const qId = (
		url.searchParams.get('contentId') ??
		url.searchParams.get('postId') ??
		url.searchParams.get('id') ??
		''
	).trim();
	if (POST_ID_RE.test(qId)) return qId;

	const segments = url.pathname.split('/').filter(Boolean);
	for (let i = 0; i < segments.length - 1; i++) {
		const seg = segments[i]!.toLowerCase();
		const next = segments[i + 1]!;
		if (
			(seg === 'post' || seg === 'cpos' || seg === 'cart' || seg === 'news') &&
			POST_ID_RE.test(next)
		) {
			return next;
		}
	}

	// 兜底：尾部数字段（但排除 profile / cpro / live 等非帖子路径）
	for (let i = segments.length - 1; i >= 0; i--) {
		const seg = segments[i]!;
		const prev = i > 0 ? segments[i - 1]!.toLowerCase() : '';
		if (POST_ID_RE.test(seg) && !NON_POST_SEGMENTS.has(prev)) {
			return seg;
		}
	}
	return '';
}

/**
 * 判断输入是否包含需要服务端跟随一次白名单跳转的币安短链 / App 分享短码（如 s.binance.com 或 app.binance.com/uni-qr/<code>）。
 */
export function isResolvableBinanceShareUrl(raw: string): boolean {
	const extracted = extractBinanceShareUrl(raw);
	if (!extracted) return false;
	try {
		const u = new URL(extracted);
		const host = u.hostname.toLowerCase();
		const path = u.pathname.toLowerCase();
		if (host === 's.binance.com') return path.length > 1;
		if (path.includes('/uni-qr/')) return !path.includes('/uni-qr/cpro/');
		return false;
	} catch {
		return false;
	}
}

/**
 * 从任意币安广场帖子链接、App 分享链接（uni-qr/cpos、uni-qr/cart）、整段分享文案、备用域名链接或纯数字 ID 提取帖子 `contentId`。
 */
export function parseSquarePostId(raw: string): string {
	const trimmed = String(raw ?? '').trim();
	if (!trimmed) return '';
	if (POST_ID_RE.test(trimmed)) return trimmed;

	// 1. 优先解析纯 URL 或整段分享文案中嵌入的币安域名 URL
	const extractedUrl = extractBinanceShareUrl(trimmed);
	if (extractedUrl) {
		try {
			const id = parsePostIdFromBinanceUrl(new URL(extractedUrl));
			if (id) return id;
		} catch {
			// fall through
		}
	}

	// 2. 兜底匹配常见路径与查询参数（兼容截断文案或自定义转发链接）
	const match =
		/(?:\/square\/(?:post|news)\/|\/feed\/post\/|\/uni-qr\/(?:cpos|cart)\/|\/post\/|[?&](?:contentId|postId|id)=)(\d{6,24})/i.exec(
			trimmed
		);
	return match?.[1] && POST_ID_RE.test(match[1]) ? match[1] : '';
}

export function splitKeywords(raw: string): string[] {
	return String(raw ?? '')
		.split(/[\n,，、;；]+/)
		.map((s) => s.trim())
		.filter((s) => s.length > 0)
		.slice(0, 20);
}

export function defaultFilterConfig(): PostDrawFilterConfig {
	return {
		keywordMode: 'none',
		keywordsText: '',
		excludeKeywordsText: '',
		startTimeMs: null,
		endTimeMs: null,
		dedupeByUser: true,
		dedupeKeep: 'earliest',
		excludeAuthor: true,
		minLength: 0
	};
}

export function normalizeReplyText(raw: string): string {
	return String(raw ?? '')
		.replace(/\s+/g, ' ')
		.trim();
}

export function unicodeLength(text: string): number {
	return Array.from(text.replace(/\s+/g, '')).length;
}

export function squareProfileUrl(username: string): string {
	const u = String(username ?? '').trim();
	if (!u || !/^[\p{L}\p{M}\p{N}_.-]{1,128}$/u.test(u) || u === '.' || u === '..') {
		return '';
	}
	return `https://www.binance.com/zh-CN/square/profile/${encodeURIComponent(u)}`;
}

export function squareReplyWebLink(replyId: string, rawLink?: string): string {
	const clean = String(rawLink ?? '').trim();
	if (clean && /^https:\/\/(?:www\.)?binance\.com\//i.test(clean)) return clean;
	if (POST_ID_RE.test(replyId)) {
		return `https://www.binance.com/zh-CN/square/post/${replyId}`;
	}
	return '';
}

export function filterPostReplies(
	replies: readonly SquarePostReply[],
	post: Pick<SquarePostMeta, 'authorSquareUid'> | null,
	config: PostDrawFilterConfig,
	excludedUids: ReadonlySet<string> = new Set()
): { eligible: SquarePostReply[]; stats: PostDrawFilterStats } {
	const keywords = splitKeywords(config.keywordsText).map((k) => k.toLocaleLowerCase());
	const excludeKeywords = splitKeywords(config.excludeKeywordsText).map((k) =>
		k.toLocaleLowerCase()
	);
	const minLen = Math.max(0, Math.floor(Number(config.minLength) || 0));
	const authorUid = post?.authorSquareUid?.trim() ?? '';

	let excludedAuthorCount = 0;
	let excludedTimeCount = 0;
	let excludedKeywordCount = 0;
	let excludedMinLengthCount = 0;
	let excludedManualCount = 0;

	const passedContent: SquarePostReply[] = [];

	for (const reply of replies) {
		const uid = reply.squareUid.trim();
		if (!uid) continue;

		if (config.excludeAuthor && authorUid && uid === authorUid) {
			excludedAuthorCount += 1;
			continue;
		}

		if (excludedUids.has(uid)) {
			excludedManualCount += 1;
			continue;
		}

		const ts = Number(reply.createTime) || 0;
		if (config.startTimeMs !== null && ts > 0 && ts < config.startTimeMs) {
			excludedTimeCount += 1;
			continue;
		}
		if (config.endTimeMs !== null && ts > 0 && ts > config.endTimeMs) {
			excludedTimeCount += 1;
			continue;
		}

		const normalized = normalizeReplyText(reply.content);
		const lower = normalized.toLocaleLowerCase();

		if (excludeKeywords.length > 0 && excludeKeywords.some((kw) => lower.includes(kw))) {
			excludedKeywordCount += 1;
			continue;
		}

		if (config.keywordMode !== 'none' && keywords.length > 0) {
			let matched = true;
			if (config.keywordMode === 'any') {
				matched = keywords.some((kw) => lower.includes(kw));
			} else if (config.keywordMode === 'all') {
				matched = keywords.every((kw) => lower.includes(kw));
			} else if (config.keywordMode === 'exact') {
				matched = keywords.some((kw) => lower === kw);
			}
			if (!matched) {
				excludedKeywordCount += 1;
				continue;
			}
		}

		if (minLen > 0 && unicodeLength(normalized) < minLen) {
			excludedMinLengthCount += 1;
			continue;
		}

		passedContent.push(reply);
	}

	let eligible: SquarePostReply[];
	let excludedDuplicateCount = 0;

	if (config.dedupeByUser) {
		const byUid = new Map<string, SquarePostReply>();
		for (const reply of passedContent) {
			const existing = byUid.get(reply.squareUid);
			if (!existing) {
				byUid.set(reply.squareUid, reply);
			} else {
				excludedDuplicateCount += 1;
				const keepNew =
					config.dedupeKeep === 'earliest'
						? reply.createTime < existing.createTime
						: reply.createTime > existing.createTime;
				if (keepNew) byUid.set(reply.squareUid, reply);
			}
		}
		eligible = [...byUid.values()];
	} else {
		eligible = passedContent;
	}

	eligible.sort((a, b) => a.createTime - b.createTime || a.id.localeCompare(b.id));

	return {
		eligible,
		stats: {
			totalRaw: replies.length,
			excludedAuthorCount,
			excludedTimeCount,
			excludedKeywordCount,
			excludedMinLengthCount,
			excludedDuplicateCount,
			excludedManualCount,
			eligibleCount: eligible.length
		}
	};
}

export function replyToWinner(reply: SquarePostReply): PostDrawWinner {
	return {
		replyId: reply.id,
		squareUid: reply.squareUid,
		displayName: reply.displayName || reply.username || '广场用户',
		username: reply.username,
		avatar: reply.avatar,
		content: normalizeReplyText(reply.content),
		createTime: reply.createTime,
		webLink: squareReplyWebLink(reply.id, reply.webLink),
		profileUrl: squareProfileUrl(reply.username)
	};
}

/**
 * 抽取单个奖项（自动排除已经中奖的用户 UID，Web Crypto 密码学安全无放回抽样）。
 */
export function drawSinglePrize(
	eligible: readonly SquarePostReply[],
	prize: PostDrawPrize,
	alreadyWonUids: ReadonlySet<string>,
	random: (n: number) => number = randomInt
): PostDrawPrizeResult {
	const available = eligible.filter((r) => !alreadyWonUids.has(r.squareUid));
	const targetCount = Math.max(1, Math.min(100, Math.floor(Number(prize.count) || 1)));
	if (available.length === 0) {
		throw new Error('当前剩余可抽奖人数为 0，请调整筛选条件或重置开奖结果');
	}
	const actualCount = Math.min(targetCount, available.length);
	const picked = sampleWithoutReplacement(available, actualCount, random);
	return {
		prizeId: prize.id,
		prizeName: prize.name.trim() || '幸运奖',
		targetCount,
		drawnAt: Date.now(),
		winners: picked.map(replyToWinner)
	};
}

/**
 * 基于有效候选池生成确定性 SHA-256 指纹（用于开奖公示核验，证明开奖前候选名单固定未被篡改）。
 */
export async function computePoolFingerprint(
	eligible: readonly SquarePostReply[]
): Promise<string> {
	const canonical = [...eligible]
		.map((r) => `${r.squareUid}:${r.id}:${r.createTime}`)
		.sort()
		.join('\n');
	const bytes = new TextEncoder().encode(canonical);
	if (globalThis.crypto?.subtle) {
		const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
		return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
	}
	// Fallback deterministic hex hash if non-secure context (dev only)
	let h1 = 0x811c9dc5;
	let h2 = 0x01000193;
	for (const b of bytes) {
		h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ (b + 17), 0x85ebca6b) >>> 0;
	}
	return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * 生成可直接粘回币安广场帖子评论区的 `@中奖人` 公示文案。
 */
export function formatWinnersCopyText(
	post: Pick<SquarePostMeta, 'title' | 'postId'>,
	results: readonly PostDrawPrizeResult[],
	options: { eligibleCount: number; shareUrl?: string } = { eligibleCount: 0 }
): string {
	const lines: string[] = [];
	lines.push(`🎉 抽奖开奖结果公示`);
	if (post.title) lines.push(`帖子：${post.title.slice(0, 60)}`);
	lines.push(`有效参与人数：${options.eligibleCount} 人`);
	lines.push('');

	for (const group of results) {
		if (group.winners.length === 0) continue;
		lines.push(`【${group.prizeName}】（${group.winners.length} 名）`);
		group.winners.forEach((w, idx) => {
			const mention = w.username ? `@${w.username}` : w.displayName;
			const snippet = w.content.length > 36 ? `${w.content.slice(0, 36)}…` : w.content;
			lines.push(
				`${idx + 1}. ${w.displayName}${w.username ? ` (${mention})` : ''}${snippet ? ` — 「${snippet}」` : ''}`
			);
		});
		lines.push('');
	}

	if (options.shareUrl) {
		lines.push(`🔍 公开开奖公示页（15天有效）：${options.shareUrl}`);
	}
	lines.push('恭喜以上中奖小伙伴！');
	return lines.join('\n').trim();
}

export function formatPostDrawCsv(
	post: Pick<SquarePostMeta, 'postId' | 'title'>,
	results: readonly PostDrawPrizeResult[],
	eligibleCount: number
): string {
	const cell = (value: unknown) => {
		let s = String(value ?? '');
		if (/^[\s]*[=+\-@]/.test(s)) s = "'" + s;
		return '"' + s.replace(/"/g, '""') + '"';
	};
	const rows: unknown[][] = [
		[
			'奖项',
			'开奖时间',
			'帖子ID',
			'帖子标题',
			'有效参与人数',
			'中奖昵称',
			'币安广场用户名',
			'Square UID',
			'中奖评论时间',
			'中奖评论内容',
			'原评论链接',
			'用户主页链接'
		]
	];
	for (const group of results) {
		const drawTimeStr = new Date(group.drawnAt).toLocaleString('zh-CN', {
			timeZone: 'Asia/Shanghai',
			hour12: false
		});
		for (const w of group.winners) {
			const replyTimeStr =
				w.createTime > 0
					? new Date(w.createTime).toLocaleString('zh-CN', {
							timeZone: 'Asia/Shanghai',
							hour12: false
						})
					: '';
			rows.push([
				group.prizeName,
				drawTimeStr,
				post.postId,
				post.title,
				eligibleCount,
				w.displayName,
				w.username,
				w.squareUid,
				replyTimeStr,
				w.content,
				w.webLink,
				w.profileUrl
			]);
		}
	}
	return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
