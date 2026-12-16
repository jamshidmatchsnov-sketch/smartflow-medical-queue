import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TelegramVerificationProvider } from './providers/telegram-verification.provider';
import { TelegramBotService } from './telegram-bot.service';
import { AuthService } from './auth.service';
import {
  VerificationToken,
  VerificationStatus,
} from './verification-token.entity';
import { User } from '../users/user.entity';

describe('Telegram Verification & Anti-Abuse (Unit Tests)', () => {
  let telegramProvider: TelegramVerificationProvider;
  let telegramBotService: TelegramBotService;
  let authService: AuthService;

  const mockTokenRepo = {
    create: vi.fn().mockImplementation((dto) => dto),
    save: vi.fn().mockImplementation((record) => Promise.resolve({ id: 'mock-id', ...record })),
    findOne: vi.fn(),
    count: vi.fn().mockResolvedValue(0),
  };

  const mockOtpRepo = {
    count: vi.fn().mockResolvedValue(0),
    delete: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
  };

  const mockUserRepo = {
    findOne: vi.fn(),
    save: vi.fn().mockImplementation((u) => Promise.resolve(u)),
  };

  const mockConfigService = {
    get: vi.fn().mockImplementation((key: string, defaultValue?: any) => {
      if (key === 'TELEGRAM_BOT_TOKEN') return 'TEST_TOKEN_NOT_LOGGED';
      if (key === 'TELEGRAM_BOT_USERNAME') return 'smartflow_clinic_bot';
      return defaultValue;
    }),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockTokenRepo.count.mockResolvedValue(0);
    mockOtpRepo.count.mockResolvedValue(0);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramVerificationProvider,
        TelegramBotService,
        {
          provide: getRepositoryToken(VerificationToken),
          useValue: mockTokenRepo,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepo,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    telegramProvider = module.get<TelegramVerificationProvider>(TelegramVerificationProvider);
    telegramBotService = module.get<TelegramBotService>(TelegramBotService);

    const mockProviderFactory: any = {
      getActiveProviderType: vi.fn().mockReturnValue('telegram'),
      getProvider: vi.fn().mockReturnValue(telegramProvider),
    };
    const mockUsersService: any = {
      findByPhone: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    };
    const mockJwtService: any = {
      sign: vi.fn().mockReturnValue('mock-jwt'),
    };

    authService = new AuthService(
      mockOtpRepo as any,
      mockTokenRepo as any,
      mockUsersService,
      mockJwtService,
      mockConfigService as any,
      mockProviderFactory,
    );
  });

  describe('1. Anti-Spoofing: Boshqa odamning kontakti rad etilishi', () => {
    it('contact.user_id !== from.id bo\'lsa xato xabari yuborilishi va telefon tasdiqlanmasligi kerak', async () => {
      const sendMessageSpy = vi.spyOn(telegramBotService, 'sendMessage').mockResolvedValue(undefined as any);

      const fakeFromId = '123456789';
      const spoofedContact = {
        phone_number: '+998901112233',
        user_id: 987654321, // Boshqa shaxsning ID si!
      };

      await telegramBotService.handleContactMessage(123456789, fakeFromId, spoofedContact);

      // Xato xabari yuborilganini tekshiramiz
      expect(sendMessageSpy).toHaveBeenCalledWith(
        123456789,
        expect.stringContaining('Boshqa shaxsning kontakti rad etildi'),
        expect.any(Object),
      );

      // Bazada token tasdiqlanmasligi kerak
      expect(mockTokenRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('2. Eskirgan token rad etilishi', () => {
    it('5 daqiqadan oshgan (expired) token orqali kirishda BadRequestException berishi kerak', async () => {
      const rawToken = 'sample-expired-token';
      const tokenHash = telegramProvider.hashToken(rawToken);

      mockTokenRepo.findOne.mockResolvedValue({
        id: 'token-uuid',
        tokenHash,
        status: VerificationStatus.PENDING,
        expiresAt: new Date(Date.now() - 1000), // Vaqti o'tgan
      });

      await expect(telegramProvider.verify({ token: rawToken })).rejects.toThrow(BadRequestException);
    });
  });

  describe('3. Qayta ishlatilgan token rad etilishi', () => {
    it('USED holatidagi token qayta yuborilganda BadRequestException berishi kerak', async () => {
      const rawToken = 'sample-used-token';
      const tokenHash = telegramProvider.hashToken(rawToken);

      mockTokenRepo.findOne.mockResolvedValue({
        id: 'token-uuid',
        tokenHash,
        status: VerificationStatus.USED,
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 200000),
      });

      await expect(telegramProvider.verify({ token: rawToken })).rejects.toThrow(BadRequestException);
    });
  });

  describe('4. Token yaratish va Xeshlash (Plaintext saqlanmaydi)', () => {
    it('initiate chaqirilganda token SHA-256 xeshi saqlanishi va logda token ko\'rinmasligi kerak', async () => {
      const result = await telegramProvider.initiate({ ipAddress: '127.0.0.1', consentAccepted: true });

      expect(result.token).toBeDefined();
      expect(result.botUrl).toContain('smartflow_clinic_bot');
      expect(mockTokenRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          tokenHash: expect.any(String),
          status: VerificationStatus.PENDING,
        }),
      );

      // Plaintext token repo yaratuvchisiga uzatilmasligi kerak (faqat tokenHash)
      const passedDto = mockTokenRepo.create.mock.calls[0][0];
      expect(passedDto.token).toBeUndefined();
      expect(passedDto.tokenHash.length).toBe(64); // SHA-256 hex uzunligi
    });
  });

  describe('5. Rate Limit (IP va Telefon raqam bo\'yicha)', () => {
    it('ayni IP dan 1 daqiqada 5 tadan ko\'p so\'rov kelganda BadRequestException berishi kerak', async () => {
      mockTokenRepo.count.mockResolvedValueOnce(5);

      await expect(
        authService.initiateVerification({ consentAccepted: true }, '192.168.1.10'),
      ).rejects.toThrow(BadRequestException);
    });

    it('ayni telefon raqamidan 1 daqiqada 3 tadan ko\'p so\'rov kelganda BadRequestException berishi kerak', async () => {
      mockTokenRepo.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
      mockOtpRepo.count.mockResolvedValueOnce(1);

      await expect(
        authService.initiateVerification({ phone: '+998901234567', consentAccepted: true }, '192.168.1.11'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('6. Rozilik (Consent) majburiyligi', () => {
    it('consentAccepted !== true bo\'lganda BadRequestException berishi kerak', async () => {
      await expect(
        authService.initiateVerification({ consentAccepted: false }, '127.0.0.1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
