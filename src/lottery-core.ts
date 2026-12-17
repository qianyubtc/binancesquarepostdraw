/*
 * 币安广场帖子抽奖助手 · Web Crypto 密码学安全随机抽样底层 (Binance Square Post Draw Random Core)
 * Author: 芊羽Wing (https://bnb.fm | https://qianyuwing.com)
 * Copyright (c) 2026 芊羽Wing. All Rights Reserved.
 * Source-Available for Security & Fairness Audit Only — 未经授权禁止复制、修改、二次分发或商业使用。
 */

export const POST_DRAW_AUTHOR_META = Object.freeze({
	author: '芊羽Wing',
	site: 'https://bnb.fm',
	home: 'https://qianyuwing.com',
	toolUrl: 'https://bnb.fm/tc',
	repo: 'https://github.com/qianyubtc/binancesquarepostdraw',
	license: 'Source-Available Security & Fairness Audit Only (All Rights Reserved)'
});

export interface CryptoProviderLike {
	getRandomValues<T extends ArrayBufferView | null>(array: T): T;
}

/**
 * 基于 Web Crypto API + 无偏拒绝采样（Rejection Sampling）生成 [0, n) 均匀分布随机整数。
 * 杜绝 Math.random() 与 2^32 % n 取模偏差。
 */
export function randomInt(
	n: number,
	cryptoProvider: CryptoProviderLike = globalThis.crypto
): number {
	if (!Number.isSafeInteger(n) || n < 1 || n > 0x100000000) {
		throw new Error('抽奖范围无效');
	}
	if (!cryptoProvider?.getRandomValues) {
		throw new Error('当前环境不支持安全随机数，请使用 HTTPS 页面');
	}
	const values = new Uint32Array(1);
	const limit = Math.floor(0x100000000 / n) * n;
	do {
		cryptoProvider.getRandomValues(values);
	} while (values[0] >= limit);
	return values[0] % n;
}

/**
 * Partial Fisher-Yates 等概率无放回抽样：从候选池中无重复抽取 count 名中奖者。
 */
export function sampleWithoutReplacement<T>(
	items: readonly T[],
	count: number,
	random: (n: number) => number = randomInt
): T[] {
	if (
		!Array.isArray(items) ||
		!Number.isSafeInteger(count) ||
		count < 0 ||
		count > items.length
	) {
		throw new Error('抽样数量无效');
	}
	const pool = items.slice();
	const selected: T[] = [];
	for (let i = 0; i < count; i++) {
		const remaining = pool.length - i;
		const offset = random(remaining);
		if (!Number.isSafeInteger(offset) || offset < 0 || offset >= remaining) {
			throw new Error('随机数超出有效范围');
		}
		const j = i + offset;
		[pool[i], pool[j]] = [pool[j], pool[i]];
		selected.push(pool[i]);
	}
	return selected;
}
