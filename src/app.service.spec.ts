import { Test, TestingModule } from '@nestjs/testing';
import { AppService } from './app.service';

describe('AppService', () => {
  let service: AppService;
  let fetchSpy: jest.SpyInstance;

  const mockFetchOk = (data: any) =>
    Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: jest.fn().mockResolvedValue(data),
    } as any);

  const mockFetchFail = (status = 500, statusText = 'Internal Server Error') =>
    Promise.resolve({
      ok: false,
      status,
      statusText,
      json: jest.fn().mockResolvedValue({}),
    } as any);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AppService],
    }).compile();

    service = module.get<AppService>(AppService);
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ─── getInsight ──────────────────────────────────────────────────────────────

  describe('getInsight', () => {
    const coingeckoResponse = {
      id: 'bitcoin',
      symbol: 'btc',
      name: 'Bitcoin',
      market_data: {
        current_price: { usd: 50000 },
        market_cap: { usd: 1_000_000_000_000 },
        total_volume: { usd: 5_000_000_000 },
        price_change_percentage_24h: 2.5,
      },
    };

    const openaiResponse = {
      choices: [
        { message: { content: '{"reasoning": "Strong momentum", "sentiment": "Bullish"}' } },
      ],
    };

    it('should return insight with correct top-level structure', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(coingeckoResponse))
        .mockResolvedValueOnce(mockFetchOk(openaiResponse));

      const result = await service.getInsight('bitcoin', {});

      expect(result.source).toBe('coingecko');
      expect(result.token).toBeDefined();
      expect(result.insight).toBeDefined();
      expect(result.model).toBeDefined();
      expect(result.error).toBeUndefined();
    });

    it('should map token fields from CoinGecko correctly', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(coingeckoResponse))
        .mockResolvedValueOnce(mockFetchOk(openaiResponse));

      const result = await service.getInsight('bitcoin', {});

      expect(result.token.id).toBe('bitcoin');
      expect(result.token.symbol).toBe('BTC');
      expect(result.token.name).toBe('Bitcoin');
      expect(result.token.market_data.current_price_usd).toBe(50000);
      expect(result.token.market_data.market_cap_usd).toBe(1_000_000_000_000);
      expect(result.token.market_data.total_volume_usd).toBe(5_000_000_000);
      expect(result.token.market_data.price_change_percentage_24h).toBe(2.5);
    });

    it('should parse OpenAI sentiment and reasoning correctly', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(coingeckoResponse))
        .mockResolvedValueOnce(mockFetchOk(openaiResponse));

      const result = await service.getInsight('bitcoin', {});

      expect(result.insight.sentiment).toBe('Bullish');
      expect(result.insight.reasoning).toBe('Strong momentum');
      expect(result.model.provider).toBe('openai');
      expect(result.model.model).toBe('gpt-4o-mini');
    });

    it('should return error object when CoinGecko API call fails', async () => {
      fetchSpy.mockResolvedValueOnce(mockFetchFail(404, 'Not Found'));

      const result = await service.getInsight('invalid-token', {});

      expect(result.error).toBeDefined();
      expect(result.insight.sentiment).toBe('Error');
    });

    it('should return error object when OpenAI API call fails', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(coingeckoResponse))
        .mockResolvedValueOnce(mockFetchFail(401, 'Unauthorized'));

      const result = await service.getInsight('bitcoin', {});

      expect(result.error).toBeDefined();
      expect(result.insight.sentiment).toBe('Error');
    });

    it('should fall back gracefully when OpenAI returns non-JSON content', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(coingeckoResponse))
        .mockResolvedValueOnce(
          mockFetchOk({ choices: [{ message: { content: 'plain text, no json here' } }] }),
        );

      const result = await service.getInsight('bitcoin', {});

      expect(result.insight.sentiment).toBe('Neutral');
      expect(result.insight.reasoning).toBe('Failed to parse AI response');
    });

    it('should handle missing market_data fields gracefully', async () => {
      const sparse = { id: 'unknown', symbol: 'unk', name: 'Unknown', market_data: {} };
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(sparse))
        .mockResolvedValueOnce(mockFetchOk(openaiResponse));

      const result = await service.getInsight('unknown', {});

      expect(result.token.market_data.current_price_usd).toBeNull();
      expect(result.token.market_data.market_cap_usd).toBeNull();
    });
  });

  // ─── getPnl ──────────────────────────────────────────────────────────────────

  describe('getPnl', () => {
    const wallet = '0x742d35Cc6634C0532925a3b8D4C9f78F462f2b56';
    const start  = '2025-01-01';
    const end    = '2025-01-03';

    const makeFill = (date: string, closedPnl: string, fee: string) => ({
      coin: 'ETH',
      closedPnl,
      fee,
      time: new Date(`${date}T12:00:00Z`).getTime(),
    });

    const makeFunding = (date: string, usdc: string) => ({
      coin: 'ETH',
      usdc,
      time: new Date(`${date}T12:00:00Z`).getTime(),
    });

    const baseState = {
      marginSummary: { accountValue: '10000' },
      assetPositions: [{ position: { coin: 'ETH', unrealizedPnl: '50' } }],
    };

    // Queue fills → funding → clearinghouseState fetch responses
    const mockHLCalls = (fills: any[], funding: any[], state: any) => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk(fills))
        .mockResolvedValueOnce(mockFetchOk(funding))
        .mockResolvedValueOnce(mockFetchOk(state));
    };

    // ── Structure ──────────────────────────────────────────────────────────────

    it('should return wallet / start / end in response', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      expect(result.wallet).toBe(wallet);
      expect(result.start).toBe(start);
      expect(result.end).toBe(end);
    });

    it('should include daily, summary, and diagnostics keys', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      expect(result.daily).toBeDefined();
      expect(result.summary).toBeDefined();
      expect(result.diagnostics).toBeDefined();
    });

    it('should set data_source to hyperliquid_api in diagnostics', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      expect(result.diagnostics.data_source).toBe('hyperliquid_api');
    });

    it('should include last_api_call timestamp in diagnostics', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      expect(result.diagnostics.last_api_call).toBeDefined();
      expect(new Date(result.diagnostics.last_api_call).toString()).not.toBe('Invalid Date');
    });

    // ── Date range ─────────────────────────────────────────────────────────────

    it('should generate one entry per day in the range', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, '2025-01-01', '2025-01-05');
      expect(result.daily).toHaveLength(5);
    });

    it('should label days with correct dates', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, '2025-01-01', '2025-01-03');
      expect(result.daily[0].date).toBe('2025-01-01');
      expect(result.daily[1].date).toBe('2025-01-02');
      expect(result.daily[2].date).toBe('2025-01-03');
    });

    it('should handle a single-day range', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, '2025-06-15', '2025-06-15');
      expect(result.daily).toHaveLength(1);
      expect(result.daily[0].date).toBe('2025-06-15');
    });

    // ── Realized PnL ───────────────────────────────────────────────────────────

    it('should sum closedPnl per day across multiple fills', async () => {
      const fills = [
        makeFill('2025-01-01', '100', '1'),
        makeFill('2025-01-01', '50',  '0.5'),
        makeFill('2025-01-02', '-20', '0.8'),
      ];
      mockHLCalls(fills, [], baseState);
      const result = await service.getPnl(wallet, start, end);

      expect(result.daily[0].realized_pnl_usd).toBe(150);
      expect(result.daily[1].realized_pnl_usd).toBe(-20);
      expect(result.daily[2].realized_pnl_usd).toBe(0);
    });

    it('should return 0 realized PnL for days with no fills', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      for (const day of result.daily) {
        expect(day.realized_pnl_usd).toBe(0);
      }
    });

    // ── Fees ───────────────────────────────────────────────────────────────────

    it('should sum fees as absolute values per day', async () => {
      const fills = [
        makeFill('2025-01-01', '0', '2.5'),
        makeFill('2025-01-01', '0', '1.5'),
      ];
      mockHLCalls(fills, [], baseState);
      const result = await service.getPnl(wallet, start, end);
      expect(result.daily[0].fees_usd).toBe(4);
    });

    it('should return 0 fees for days with no fills', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      for (const day of result.daily) {
        expect(day.fees_usd).toBe(0);
      }
    });

    // ── Funding ────────────────────────────────────────────────────────────────

    it('should aggregate funding per day with correct sign', async () => {
      const funding = [
        makeFunding('2025-01-01', '-0.5'),
        makeFunding('2025-01-02', '1.2'),
      ];
      mockHLCalls([], funding, baseState);
      const result = await service.getPnl(wallet, start, end);

      expect(result.daily[0].funding_usd).toBe(-0.5);
      expect(result.daily[1].funding_usd).toBe(1.2);
      expect(result.daily[2].funding_usd).toBe(0);
    });

    // ── Unrealized PnL ─────────────────────────────────────────────────────────

    it('should assign unrealized PnL from open positions only to today', async () => {
      const today = new Date().toISOString().split('T')[0];
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, today, today);
      expect(result.daily[0].unrealized_pnl_usd).toBe(50);
    });

    it('should set unrealized PnL to 0 for all historical dates', async () => {
      mockHLCalls([], [], baseState);
      const result = await service.getPnl(wallet, start, end);
      for (const day of result.daily) {
        expect(day.unrealized_pnl_usd).toBe(0);
      }
    });

    it('should sum unrealized PnL across multiple open positions', async () => {
      const today = new Date().toISOString().split('T')[0];
      const stateMulti = {
        marginSummary: { accountValue: '10000' },
        assetPositions: [
          { position: { coin: 'ETH', unrealizedPnl: '30' } },
          { position: { coin: 'BTC', unrealizedPnl: '-10' } },
        ],
      };
      mockHLCalls([], [], stateMulti);
      const result = await service.getPnl(wallet, today, today);
      expect(result.daily[0].unrealized_pnl_usd).toBe(20);
    });

    // ── Net PnL ────────────────────────────────────────────────────────────────

    it('should compute net_pnl_usd = realized + unrealized - fees + funding', async () => {
      const fills   = [makeFill('2025-01-01', '100', '2')];
      const funding = [makeFunding('2025-01-01', '-0.5')];
      mockHLCalls(fills, funding, baseState);

      const result = await service.getPnl(wallet, start, end);
      // net = 100 + 0 (unrealized, not today) - 2 + (-0.5) = 97.5
      expect(result.daily[0].net_pnl_usd).toBe(97.5);
    });

    // ── Equity ─────────────────────────────────────────────────────────────────

    it('should anchor equity so the last day equals current account value', async () => {
      const fills = [
        makeFill('2025-01-01', '100',  '0'),
        makeFill('2025-01-02', '200',  '0'),
        makeFill('2025-01-03', '-50',  '0'),
      ];
      mockHLCalls(fills, [], baseState); // accountValue = 10000, net range PnL = 250
      const result = await service.getPnl(wallet, start, end);

      // equity should walk up to accountValue by end of range
      expect(result.daily[2].equity_usd).toBe(10000);
    });

    it('should compute equity cumulatively across days', async () => {
      const fills = [
        makeFill('2025-01-01', '100', '0'),
        makeFill('2025-01-02', '200', '0'),
        makeFill('2025-01-03', '-50', '0'),
      ];
      mockHLCalls(fills, [], baseState);
      const result = await service.getPnl(wallet, start, end);

      // totalNet = 250, starting equity = 10000 - 250 = 9750
      expect(result.daily[0].equity_usd).toBe(9850);   // 9750 + 100
      expect(result.daily[1].equity_usd).toBe(10050);  // 9850 + 200
      expect(result.daily[2].equity_usd).toBe(10000);  // 10050 - 50
    });

    // ── Summary ────────────────────────────────────────────────────────────────

    it('should compute correct summary totals', async () => {
      const fills   = [
        makeFill('2025-01-01', '100', '2'),
        makeFill('2025-01-02', '50',  '1'),
      ];
      const funding = [
        makeFunding('2025-01-01', '-0.5'),
        makeFunding('2025-01-03', '0.3'),
      ];
      mockHLCalls(fills, funding, baseState);
      const result = await service.getPnl(wallet, start, end);

      expect(result.summary.total_realized_usd).toBe(150);
      expect(result.summary.total_fees_usd).toBe(3);
      expect(result.summary.total_funding_usd).toBe(-0.2);
      // net = 97.5 + 49 + 0.3 = 146.8
      expect(result.summary.net_pnl_usd).toBe(146.8);
    });

    it('should return zero summary for a wallet with no activity', async () => {
      mockHLCalls([], [], { marginSummary: { accountValue: '5000' }, assetPositions: [] });
      const result = await service.getPnl(wallet, start, end);

      expect(result.summary.total_realized_usd).toBe(0);
      expect(result.summary.total_unrealized_usd).toBe(0);
      expect(result.summary.total_fees_usd).toBe(0);
      expect(result.summary.total_funding_usd).toBe(0);
      expect(result.summary.net_pnl_usd).toBe(0);
    });

    // ── Error handling ─────────────────────────────────────────────────────────

    it('should throw when the fills API call fails', async () => {
      fetchSpy.mockResolvedValue(mockFetchFail());
      await expect(service.getPnl(wallet, start, end)).rejects.toThrow('Hyperliquid API error');
    });

    it('should throw when the funding API call fails', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk([]))
        .mockResolvedValueOnce(mockFetchFail())
        .mockResolvedValueOnce(mockFetchOk(baseState));
      await expect(service.getPnl(wallet, start, end)).rejects.toThrow('Hyperliquid API error');
    });

    it('should throw when the clearinghouseState API call fails', async () => {
      fetchSpy
        .mockResolvedValueOnce(mockFetchOk([]))
        .mockResolvedValueOnce(mockFetchOk([]))
        .mockResolvedValueOnce(mockFetchFail());
      await expect(service.getPnl(wallet, start, end)).rejects.toThrow('Hyperliquid API error');
    });
  });
});
