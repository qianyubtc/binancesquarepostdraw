/*
 * 币安广场帖子抽奖助手 · 公平性与安全性审计单测
 * Author: 芊羽Wing (https://bnb.fm | https://qianyuwing.com)
 * Copyright (c) 2026 芊羽Wing. All Rights Reserved.
 */

import { describe, expect, it } from 'vitest';
import { POST_DRAW_AUTHOR_META, randomInt, sampleWithoutReplacement } from '../src/lottery-core.ts';
import {
	computePoolFingerprint,
	defaultFilterConfig,
	drawSinglePrize,
	extractBinanceShareUrl,
	filterPostReplies,
	formatPostDrawCsv,
	formatWinnersCopyText,
	isResolvableBinanceShareUrl,
	parseSquarePostId,
	POST_DRAW_CORE_SIGNATURE,
	type SquarePostReply
} from '../src/post-draw-engine.ts';

function makeReply(
	overrides: Partial<SquarePostReply> & { id: string; squareUid: string }
): SquarePostReply {
	return {
		displayName: `用户_${overrides.squareUid}`,
		username: `user_${overrides.squareUid}`,
		avatar: '',
		content: '祝币安越来越好 BNB',
		createTime: 1_797_400_000_000,
		webLink: `https://www.binance.com/zh-CN/square/post/${overrides.id}`,
		...overrides
	};
}

describe('币安广场帖子抽奖助手 · 核心公平性与安全审计测试', () => {
	it('保留作者署名元信息且随机拒绝采样消除取模偏差', () => {
		expect(POST_DRAW_AUTHOR_META.author).toBe('芊羽Wing');
		expect(POST_DRAW_CORE_SIGNATURE).toContain('bnb.fm');
		expect(POST_DRAW_CORE_SIGNATURE).toContain('qianyuwing.com');

		// 构造模拟 CryptoProvider：第一次返回超出 2^32 - (2^32 % 3) 的尾部值，验证拒绝采样自动丢弃并重采
		const sequence = [0xffffffff, 4];
		let idx = 0;
		const mockCrypto = {
			getRandomValues<T extends ArrayBufferView | null>(arr: T): T {
				const u32 = arr as unknown as Uint32Array;
				u32[0] = sequence[idx++] ?? 0;
				return arr;
			}
		};
		expect(randomInt(3, mockCrypto)).toBe(1); // 4 % 3 === 1，跳过 0xffffffff
		expect(idx).toBe(2);

		const sampled = sampleWithoutReplacement(['A', 'B', 'C', 'D', 'E'], 3);
		expect(sampled).toHaveLength(3);
		expect(new Set(sampled).size).toBe(3);
	});

	it('准确从 binance.com、App 分享链接（uni-qr/cpos）、分享文案、备用域名与纯数字提取帖子 ID', () => {
		expect(parseSquarePostId('399460668747730')).toBe('399460668747730');
		expect(parseSquarePostId('https://www.binance.com/zh-CN/square/post/399460668747730')).toBe(
			'399460668747730'
		);
		expect(
			parseSquarePostId(
				'https://app.binance.com/uni-qr/cpos/399604787631510?l=zh-CN&r=I3T9Q3JR&uc=web_square_share_link&us=copylink'
			)
		).toBe('399604787631510');
		expect(
			parseSquarePostId(
				'快来参与转发抽奖！https://app.binance.com/uni-qr/cpos/399604787631510?l=zh-CN&uc=web_square_share_link 截止今晚8点。'
			)
		).toBe('399604787631510');
		expect(
			parseSquarePostId('https://app.binance.com/uni-qr/cart/399604787631510?l=zh-CN')
		).toBe('399604787631510');
		expect(
			parseSquarePostId('https://www.bsmkweb.net/zh-CN/square/post/385294861732602')
		).toBe('385294861732602');
		expect(parseSquarePostId('https://www.maxweb.cc/zh-CN/square/post/385294861732602')).toBe(
			'385294861732602'
		);
		// 创作者主页分享链接不应误识别为帖子
		expect(parseSquarePostId('https://app.binance.com/uni-qr/cpro/399604787631510')).toBe('');
		expect(parseSquarePostId('not-a-valid-post')).toBe('');

		expect(extractBinanceShareUrl('看看这个 https://s.binance.com/AbC123，超赞')).toBe(
			'https://s.binance.com/AbC123'
		);
		expect(isResolvableBinanceShareUrl('https://s.binance.com/AbC123')).toBe(true);
		expect(isResolvableBinanceShareUrl('https://app.binance.com/uni-qr/AbC123')).toBe(true);
		expect(isResolvableBinanceShareUrl('https://app.binance.com/uni-qr/cpro/12345678')).toBe(
			false
		);
		expect(isResolvableBinanceShareUrl('https://evil.example/uni-qr/AbC123')).toBe(false);
	});

	it('完整执行排除作者、时间段、关键词、排除词、最少字数与一人一票去重', () => {
		const t0 = 1_797_400_000_000;
		const replies: SquarePostReply[] = [
			makeReply({
				id: '1',
				squareUid: 'author-1',
				content: '谢谢大家参与 BNB',
				createTime: t0 + 1000
			}),
			makeReply({ id: '2', squareUid: 'u1', content: '看好 BNB', createTime: t0 + 2000 }),
			makeReply({
				id: '3',
				squareUid: 'u1',
				content: '再次支持 BNB 冲冲冲',
				createTime: t0 + 5000
			}),
			makeReply({ id: '4', squareUid: 'u2', content: 'BNB', createTime: t0 + 3000 }),
			makeReply({ id: '5', squareUid: 'u3', content: 'BNB 广告代发', createTime: t0 + 4000 }),
			makeReply({ id: '6', squareUid: 'u4', content: '来晚了 BNB', createTime: t0 + 90_000 }),
			makeReply({ id: '7', squareUid: 'u5', content: '只聊 ETH 哦', createTime: t0 + 4000 }),
			makeReply({
				id: '8',
				squareUid: 'u6',
				content: '手动剔除的 BNB 刷屏',
				createTime: t0 + 4500
			})
		];

		const cfg = {
			...defaultFilterConfig(),
			keywordMode: 'any' as const,
			keywordsText: 'bnb',
			excludeKeywordsText: '广告',
			startTimeMs: t0,
			endTimeMs: t0 + 60_000,
			dedupeByUser: true,
			dedupeKeep: 'earliest' as const,
			excludeAuthor: true,
			minLength: 4
		};

		const { eligible, stats } = filterPostReplies(
			replies,
			{ authorSquareUid: 'author-1' },
			cfg,
			new Set(['u6'])
		);

		expect(stats.totalRaw).toBe(8);
		expect(stats.excludedAuthorCount).toBe(1);
		expect(stats.excludedManualCount).toBe(1);
		expect(stats.excludedTimeCount).toBe(1);
		expect(stats.excludedKeywordCount).toBe(2);
		expect(stats.excludedMinLengthCount).toBe(1);
		expect(stats.excludedDuplicateCount).toBe(1);
		expect(eligible).toHaveLength(1);
		expect(eligible[0]!.id).toBe('2');
	});

	it('多奖项连续抽取自动排除已中奖者并生成稳定 SHA-256 指纹与防注入 CSV', async () => {
		const pool = Array.from({ length: 10 }, (_, i) =>
			makeReply({ id: `10000${i}`, squareUid: `uid_${i}`, content: `=SUM(1,2) 第${i}条评论` })
		);
		const won = new Set<string>();
		const r1 = drawSinglePrize(pool, { id: 'p1', name: '一等奖', count: 2 }, won, () => 0);
		r1.winners.forEach((w) => won.add(w.squareUid));
		const r2 = drawSinglePrize(pool, { id: 'p2', name: '二等奖', count: 3 }, won, () => 0);

		expect(r1.winners).toHaveLength(2);
		expect(r2.winners).toHaveLength(3);
		const overlap = r2.winners.filter((w) =>
			r1.winners.some((x) => x.squareUid === w.squareUid)
		);
		expect(overlap).toHaveLength(0);

		const fp1 = await computePoolFingerprint(pool);
		const fp2 = await computePoolFingerprint([...pool].reverse());
		expect(fp1).toBe(fp2);
		expect(fp1).toHaveLength(64);

		const copy = formatWinnersCopyText(
			{ postId: '399460668747730', title: '测试发帖抽奖' },
			[r1, r2],
			{ eligibleCount: 10, shareUrl: 'https://bnb.fm/tc/r/ABCD2345' }
		);
		expect(copy).toContain('一等奖');
		expect(copy).toContain('https://bnb.fm/tc/r/ABCD2345');

		const csvText = formatPostDrawCsv(
			{ postId: '399460668747730', title: '测试发帖抽奖' },
			[r1],
			10
		);
		expect(csvText).toContain("'=SUM(1,2)");
	});
});
