import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let controller: AppController;
  let service: AppService;

  const VALID_WALLET = '0x742d35cc6634c0532925a3b8d4c9f78f462f2b56';

  const mockInsight = {
    source: 'coingecko',
    token: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', market_data: {} },
    insight: { reasoning: 'Strong momentum', sentiment: 'Bullish' },
    model: { provider: 'openai', model: 'gpt-4o-mini' },
  };

  const mockPnl = {
    wallet: '0x742d35cc6634c0532925a3b8d4c9f78f462f2b56',
    start: '2025-01-01',
    end: '2025-01-03',
    daily: [],
    summary: {},
    diagnostics: { data_source: 'hyperliquid_api' },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: AppService,
          useValue: {
            getHello:   jest.fn().mockReturnValue('Hello World!'),
            getInsight: jest.fn().mockResolvedValue(mockInsight),
            getPnl:     jest.fn().mockResolvedValue(mockPnl),
          },
        },
      ],
    }).compile();

    controller = module.get<AppController>(AppController);
    service    = module.get<AppService>(AppService);
  });

  // ─── GET / ───────────────────────────────────────────────────────────────────

  describe('GET /', () => {
    it('should return "Hello World!"', () => {
      expect(controller.getHello()).toBe('Hello World!');
    });
  });

  // ─── POST /api/token/:id/insight ─────────────────────────────────────────────

  describe('POST /api/token/:id/insight', () => {
    it('should return insight for a valid token ID', async () => {
      const result = await controller.createInsight('bitcoin', {});
      expect(result).toEqual(mockInsight);
      expect(service.getInsight).toHaveBeenCalledWith('bitcoin', {});
    });

    it('should throw BadRequestException for an empty token ID', async () => {
      await expect(controller.createInsight('', {}))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for a whitespace-only token ID', async () => {
      await expect(controller.createInsight('   ', {}))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw InternalServerErrorException when service returns an error field', async () => {
      jest.spyOn(service, 'getInsight').mockResolvedValue({ error: 'CoinGecko failed' });
      await expect(controller.createInsight('bitcoin', {}))
        .rejects.toThrow(InternalServerErrorException);
    });

    it('should throw InternalServerErrorException when service throws', async () => {
      jest.spyOn(service, 'getInsight').mockRejectedValue(new Error('network error'));
      await expect(controller.createInsight('bitcoin', {}))
        .rejects.toThrow(InternalServerErrorException);
    });

    it('should pass the request body through to the service', async () => {
      const body = { extra: 'data' };
      await controller.createInsight('ethereum', body);
      expect(service.getInsight).toHaveBeenCalledWith('ethereum', body);
    });
  });

  // ─── GET /api/hyperliquid/:wallet/pnl ────────────────────────────────────────

  describe('GET /api/hyperliquid/:wallet/pnl', () => {
    it('should return PNL data for valid inputs', async () => {
      const result = await controller.getPnl(VALID_WALLET, '2025-01-01', '2025-01-03');
      expect(result).toEqual(mockPnl);
      expect(service.getPnl).toHaveBeenCalledWith(VALID_WALLET, '2025-01-01', '2025-01-03');
    });

    it('should throw BadRequestException for an empty wallet address', async () => {
      await expect(controller.getPnl('', '2025-01-01', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for a whitespace-only wallet address', async () => {
      await expect(controller.getPnl('   ', '2025-01-01', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for a non-Ethereum wallet address', async () => {
      await expect(controller.getPnl('not-a-wallet', '2025-01-01', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for a malformed hex address', async () => {
      await expect(controller.getPnl('0xZZZZ', '2025-01-01', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when start date is missing', async () => {
      await expect(controller.getPnl(VALID_WALLET, '', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when end date is missing', async () => {
      await expect(controller.getPnl(VALID_WALLET, '2025-01-01', ''))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for start date in DD-MM-YYYY format', async () => {
      await expect(controller.getPnl(VALID_WALLET, '01-01-2025', '2025-01-03'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for end date in MM/DD/YYYY format', async () => {
      await expect(controller.getPnl(VALID_WALLET, '2025-01-01', '01/03/2025'))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw InternalServerErrorException when service throws', async () => {
      jest.spyOn(service, 'getPnl').mockRejectedValue(new Error('Hyperliquid API error: 500'));
      await expect(controller.getPnl(VALID_WALLET, '2025-01-01', '2025-01-03'))
        .rejects.toThrow(InternalServerErrorException);
    });

    it('should propagate the service error message', async () => {
      jest.spyOn(service, 'getPnl').mockRejectedValue(new Error('Hyperliquid API error: 503 Service Unavailable'));
      await expect(controller.getPnl(VALID_WALLET, '2025-01-01', '2025-01-03'))
        .rejects.toThrow('Hyperliquid API error: 503 Service Unavailable');
    });
  });
});
