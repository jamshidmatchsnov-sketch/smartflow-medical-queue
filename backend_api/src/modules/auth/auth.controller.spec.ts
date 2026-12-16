import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UserRole } from '../../common/enums';
import { Response } from 'express';

describe('AuthController', () => {
  let controller: AuthController;
  let mockAuthService: any;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    mockAuthService = {
      requestOtp: vi.fn(),
      verifyOtp: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
    };

    mockResponse = {
      cookie: vi.fn(),
      clearCookie: vi.fn(),
    };

    controller = new AuthController(mockAuthService as AuthService);
  });

  it('requestOtp: should call authService.requestOtp', async () => {
    mockAuthService.requestOtp.mockResolvedValue({
      message: 'Tasdiqlash kodi telefon raqamingizga yuborildi',
      phone: '+998901234567',
    });

    const result = await controller.requestOtp({ phone: '+998901234567' });

    expect(result.phone).toBe('+998901234567');
    expect(mockAuthService.requestOtp).toHaveBeenCalledWith({ phone: '+998901234567' });
  });

  it('verifyOtp: should verify code and set cookie', async () => {
    mockAuthService.verifyOtp.mockResolvedValue({
      accessToken: 'jwt-token-123',
      user: { id: 'u1', phone: '+998901234567', role: UserRole.PATIENT },
    });

    const result = await controller.verifyOtp(
      { phone: '+998901234567', code: '123456' },
      mockResponse as Response,
    );

    expect(result.accessToken).toBe('jwt-token-123');
    expect(mockResponse.cookie).toHaveBeenCalledWith(
      'access_token',
      'jwt-token-123',
      expect.objectContaining({ httpOnly: true, path: '/' }),
    );
  });

  it('login: should login staff and set cookie', async () => {
    mockAuthService.login.mockResolvedValue({
      accessToken: 'staff-token-456',
      user: { id: 'u2', phone: '+998901111111', role: UserRole.DOCTOR },
    });

    const result = await controller.login(
      { phone: '+998901111111', password: 'Doctor123!' },
      mockResponse as Response,
    );

    expect(result.user.role).toBe(UserRole.DOCTOR);
    expect(mockResponse.cookie).toHaveBeenCalled();
  });

  it('logout: should clear cookie', async () => {
    const result = await controller.logout(mockResponse as Response);

    expect(result.message).toContain('Muvaffaqiyatli');
    expect(mockResponse.clearCookie).toHaveBeenCalledWith(
      'access_token',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('getProfile: should return current user', async () => {
    const mockUser: any = { id: 'u3', phone: '+998900000001', role: UserRole.HOSPITAL_ADMIN };
    const result = await controller.getProfile(mockUser);

    expect(result).toEqual(mockUser);
  });
});
