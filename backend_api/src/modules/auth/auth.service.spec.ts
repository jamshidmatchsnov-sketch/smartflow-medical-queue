import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthService } from './auth.service';
import { UserRole, UserStatus } from '../../common/enums';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';

describe('AuthService', () => {
  let authService: AuthService;
  let mockOtpRepo: any;
  let mockVerificationTokenRepo: any;
  let mockUsersService: any;
  let mockJwtService: any;
  let mockConfigService: any;
  let mockProviderFactory: any;

  beforeEach(() => {
    mockOtpRepo = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn().mockImplementation((dto) => dto),
      save: vi.fn().mockImplementation((entity) => Promise.resolve({ id: 'mock-otp-id', ...entity })),
      findOne: vi.fn(),
    };

    mockVerificationTokenRepo = {
      create: vi.fn().mockImplementation((dto) => dto),
      save: vi.fn().mockImplementation((entity) => Promise.resolve({ id: 'mock-token-id', ...entity })),
      findOne: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    };

    mockUsersService = {
      findByPhone: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    };

    mockJwtService = {
      sign: vi.fn().mockReturnValue('mock-jwt-token'),
    };

    mockConfigService = {
      get: vi.fn().mockImplementation((key: string, defaultVal: any) => {
        if (key === 'OTP_EXPIRES_SECONDS') return 300;
        if (key === 'OTP_MAX_ATTEMPTS') return 5;
        if (key === 'JWT_SECRET') return 'test-secret';
        if (key === 'TELEGRAM_BOT_USERNAME') return 'smartflow_clinic_bot';
        return defaultVal;
      }),
    };

    mockProviderFactory = {
      getActiveProviderType: vi.fn().mockReturnValue('telegram'),
      getProvider: vi.fn(),
    };

    authService = new AuthService(
      mockOtpRepo,
      mockVerificationTokenRepo,
      mockUsersService,
      mockJwtService,
      mockConfigService,
      mockProviderFactory,
    );
  });

  describe('requestOtp', () => {
    it('should generate a 6-digit OTP and save hashed version', async () => {
      const result = await authService.requestOtp({ phone: '+998901234567' });

      expect(result.phone).toBe('+998901234567');
      expect(result.message).toContain('Tasdiqlash kodi');
      expect(mockOtpRepo.delete).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '+998901234567' }),
      );
      expect(mockOtpRepo.create).toHaveBeenCalled();
      expect(mockOtpRepo.save).toHaveBeenCalled();

      const createdOtp = mockOtpRepo.create.mock.calls[0][0];
      expect(createdOtp.phone).toBe('+998901234567');
      expect(createdOtp.codeHash).toBeDefined();
      expect(createdOtp.attempts).toBe(0);
      expect(createdOtp.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('verifyOtp', () => {
    it('should verify OTP successfully and issue a JWT', async () => {
      const phone = '+998901234567';
      const plainCode = '123456';
      const codeHash = createHash('sha256').update(plainCode).digest('hex');

      mockOtpRepo.findOne.mockResolvedValue({
        id: 'otp-1',
        phone,
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
        usedAt: null,
      });

      const mockUser = {
        id: 'user-1',
        phone,
        fullName: 'Test Patient',
        role: UserRole.PATIENT,
        status: UserStatus.ACTIVE,
      };
      mockUsersService.findByPhone.mockResolvedValue(mockUser);

      const result = await authService.verifyOtp({ phone, code: plainCode });

      expect(result.accessToken).toBe('mock-jwt-token');
      expect(result.user.phone).toBe(phone);
      expect(mockOtpRepo.save).toHaveBeenCalled();
    });

    it('should reject incorrect OTP and increment attempts', async () => {
      const phone = '+998901234567';
      const codeHash = createHash('sha256').update('999999').digest('hex');

      mockOtpRepo.findOne.mockResolvedValue({
        id: 'otp-1',
        phone,
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 60000),
        usedAt: null,
      });

      await expect(
        authService.verifyOtp({ phone, code: '000000' }),
      ).rejects.toThrow('Noto\'g\'ri kod');

      expect(mockOtpRepo.save).toHaveBeenCalled();
    });
  });

  describe('password login and Argon2id', () => {
    it('should authenticate user with valid Argon2id password', async () => {
      const phone = '+998901111111';
      const password = 'DoctorPassword123!';
      const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

      mockUsersService.findByPhone.mockResolvedValue({
        id: 'doctor-1',
        phone,
        fullName: 'Dr. Alisher Vohidov',
        role: UserRole.DOCTOR,
        status: UserStatus.ACTIVE,
        passwordHash,
      });

      const result = await authService.login({ phone, password });

      expect(result.accessToken).toBe('mock-jwt-token');
      expect(result.user.role).toBe(UserRole.DOCTOR);
      expect((result.user as any).passwordHash).toBeUndefined();
    });

    it('should reject invalid password', async () => {
      const phone = '+998901111111';
      const passwordHash = await argon2.hash('CorrectPass', { type: argon2.argon2id });

      mockUsersService.findByPhone.mockResolvedValue({
        id: 'doctor-1',
        phone,
        fullName: 'Dr. Alisher Vohidov',
        role: UserRole.DOCTOR,
        status: UserStatus.ACTIVE,
        passwordHash,
      });

      await expect(
        authService.login({ phone, password: 'WrongPassword' }),
      ).rejects.toThrow('Telefon raqam yoki parol noto\'g\'ri');
    });
  });

  describe('register', () => {
    it('should register a new patient and hash password with Argon2id', async () => {
      mockUsersService.findByPhone.mockResolvedValue(null);
      mockUsersService.create.mockImplementation((data: Record<string, unknown>) => Promise.resolve({
        id: 'new-user-1',
        ...data,
        status: UserStatus.ACTIVE,
      }));

      const result = await authService.register({
        phone: '+998911000001',
        fullName: 'Dilshod Karimov',
        password: 'SecurePassword123!',
      });

      expect(result.accessToken).toBe('mock-jwt-token');
      expect(result.user.fullName).toBe('Dilshod Karimov');
      expect(mockUsersService.create).toHaveBeenCalled();
      const createArg = mockUsersService.create.mock.calls[0][0];
      expect(createArg.passwordHash).toBeDefined();
      expect(createArg.passwordHash).not.toBe('SecurePassword123!');
    });
  });
});
