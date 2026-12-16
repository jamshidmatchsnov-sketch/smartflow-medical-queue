import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Res,
  Req,
  Ip,
  UseGuards,
  HttpCode,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Response, Request } from 'express';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AuthService } from './auth.service';
import { OtpRequestDto } from './dto/otp-request.dto';
import { OtpVerifyDto } from './dto/otp-verify.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { InitiateVerificationDto } from './dto/initiate-verification.dto';
import { VerifyVerificationDto } from './dto/verify-verification.dto';
import { RegisterStartDto } from './dto/register-start.dto';
import { LoginStartDto } from './dto/login-start.dto';
import { VerifyCodeDto } from './dto/verify-code.dto';
import { ResendCodeDto } from './dto/resend-code.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { PatientLoginDto } from './dto/patient-login.dto';
import { PatientSetupPasswordDto } from './dto/patient-setup-password.dto';
import { PasswordResetStartDto } from './dto/password-reset-start.dto';
import { UploadAvatarDto } from './dto/upload-avatar.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('config')
  @ApiOperation({ summary: 'Autentifikatsiya konfiguratsiyasini olish' })
  @ApiResponse({ status: 200, description: 'Provayder va bot sozlamalari' })
  getConfig() {
    return this.authService.getConfig();
  }

  @Get('csrf')
  @ApiOperation({ summary: 'CSRF token olish (brauzer sessiyalari uchun)' })
  getCsrfToken(@Res({ passthrough: true }) res: Response) {
    const csrfToken = randomBytes(24).toString('hex');
    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    return { csrfToken };
  }

  @Post('register/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Telegram orqali ro\'yxatdan o\'tishni boshlash (bir martalik havola)' })
  @ApiResponse({ status: 200, description: 'Bir martalik token va Telegram bot havolasi' })
  async startRegistration(
    @Body() dto: RegisterStartDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || ip;
    return this.authService.startRegistration(dto, clientIp);
  }

  @Post('login/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mavjud foydalanuvchi uchun Telegram kodini yuborish yoki bog\'lash havolasi' })
  @ApiResponse({ status: 200, description: 'Tasdiqlash so\'rovi qabul qilindi' })
  async startLogin(
    @Body() dto: LoginStartDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || ip;
    return this.authService.startLogin(dto, clientIp);
  }

  @Post('password-reset/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bemor paroli unutilganda Telegram bot orqali qayta tasdiqlashni boshlash' })
  @ApiResponse({ status: 200, description: 'Parolni tiklash so\'rovi qabul qilindi' })
  async startPasswordReset(
    @Body() dto: PasswordResetStartDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || ip;
    return this.authService.startPasswordReset(dto, clientIp);
  }

  @Post('patient/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bemorning Ism + Familiya + Parol orqali kirishi' })
  @ApiResponse({ status: 200, description: 'Muvaffaqiyatli autentifikatsiya' })
  async patientLogin(
    @Body() dto: PatientLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.patientLogin(dto);
    this.setTokenCookie(res, result.accessToken);
    return result;
  }

  @Post('patient/setup-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Bemor profilini (ism, familiya) va shaxsiy parolini (4+ belgi) o\'rnatish' })
  @ApiResponse({ status: 200, description: 'Profil va parol saqlandi' })
  async setupPatientPassword(
    @CurrentUser() user: User,
    @Body() dto: PatientSetupPasswordDto,
  ) {
    return this.authService.setupPatientProfileAndPassword(user.id, dto);
  }

  @Get('session/:token/status')
  @ApiOperation({ summary: 'Telegram tasdiqlash sessiyasi holatini so\'rash (polling)' })
  async getSessionStatus(@Param('token') token: string) {
    return this.authService.getSessionStatus(token);
  }

  @Post('resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '6 xonali tasdiqlash kodini qayta yuborish (60 soniya cheklov)' })
  async resendCode(
    @Body() dto: ResendCodeDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || ip;
    return this.authService.resendCode(dto, clientIp);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '6 xonali Telegram kodini tekshirish va tizimga kirish' })
  @ApiResponse({ status: 200, description: 'Foydalanuvchi tasdiqlandi, cookie va CSRF o\'rnatildi' })
  async verifyCode(
    @Body() dto: VerifyCodeDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyCodeAndAuthenticate(dto);
    this.setTokenCookie(res, result.accessToken);
    return result;
  }

  @Post('verification/initiate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tasdiqlash sessiyasini boshlash (Telegram / Mock / SMS)' })
  @ApiResponse({ status: 200, description: 'Sessiya boshlandi' })
  async initiateVerification(
    @Body() dto: InitiateVerificationDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || ip;
    return this.authService.initiateVerification(dto, clientIp);
  }

  @Post('verification/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tasdiqlash holatini tekshirish / yakunlash' })
  @ApiResponse({ status: 200, description: 'Tekshiruv natijasi' })
  async verifyVerification(
    @Body() dto: VerifyVerificationDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyVerification(dto);
    if (result.verified && result.accessToken) {
      this.setTokenCookie(res, result.accessToken);
    }
    return result;
  }

  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SMS tasdiqlash kodini so\'rash' })
  @ApiResponse({ status: 200, description: 'SMS kod yuborildi (konsolga chiqdi)' })
  @ApiResponse({ status: 400, description: 'Noto\'g\'ri telefon raqami formati' })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  async requestOtp(@Body() dto: OtpRequestDto) {
    return this.authService.requestOtp(dto);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SMS kodni tekshirish va tizimga kirish' })
  @ApiResponse({ status: 200, description: 'Sessiya yaratildi, cookie o\'rnatildi' })
  @ApiResponse({ status: 400, description: 'Noto\'g\'ri yoki muddati o\'tgan kod' })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  async verifyOtp(
    @Body() dto: OtpVerifyDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyOtp(dto);
    this.setTokenCookie(res, result.accessToken);
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Telefon va parol orqali tizimga kirish' })
  @ApiResponse({ status: 200, description: 'Muvaffaqiyatli autentifikatsiya' })
  @ApiResponse({ status: 400, description: 'Validatsiya xatosi' })
  @ApiResponse({ status: 401, description: 'Telefon yoki parol noto\'g\'ri' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req?: Request,
  ) {
    const result = await this.authService.login(dto);
    if (req?.headers?.['x-auth-mode'] !== 'bearer') {
      this.setTokenCookie(res, result.accessToken);
    }
    return result;
  }

  @Post('register')
  @ApiOperation({ summary: 'Yangi foydalanuvchini ro\'yxatdan o\'tkazish' })
  @ApiResponse({ status: 201, description: 'Foydalanuvchi yaratildi' })
  @ApiResponse({ status: 400, description: 'Validatsiya xatosi' })
  @ApiResponse({ status: 409, description: 'Telefon raqami allaqachon mavjud' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto);
    this.setTokenCookie(res, result.accessToken);
    return result;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tizimdan chiqish' })
  @ApiResponse({ status: 200, description: 'Muvaffaqiyatli chiqildi' })
  async logout(@Res({ passthrough: true }) res: Response, @Req() req?: Request) {
    if (req?.headers?.['x-auth-mode'] !== 'bearer') {
      res.clearCookie('access_token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
      });
    }
    return { message: 'Muvaffaqiyatli chiqildi' };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Parolni almashtirish (birinchi kirishda majburiy)' })
  @ApiResponse({ status: 200, description: 'Parol muvaffaqiyatli almashtirildi' })
  @ApiResponse({ status: 400, description: 'Joriy parol noto\'g\'ri yoki yangi parol talablarga javob bermaydi' })
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Joriy foydalanuvchi profilini olish' })
  @ApiResponse({ status: 200, description: 'Foydalanuvchi profili' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  async getProfile(@CurrentUser() user: User) {
    return user;
  }

  @Post('me/avatar')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Profil rasmini yuklash (JPG/PNG/WebP, <= 2 MB)' })
  async uploadMyAvatar(
    @CurrentUser() user: User,
    @Body() dto: UploadAvatarDto,
  ) {
    return this.authService.uploadMyAvatar(user.id, dto.imageBase64);
  }

  @Get('avatar/:filename')
  @ApiOperation({ summary: 'Yuklangan profil rasmini olish' })
  getAvatar(@Param('filename') filename: string, @Res() res: Response) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(filename)) {
      throw new NotFoundException('Rasm topilmadi');
    }
    const avatarPath = path.resolve(process.cwd(), 'storage', 'avatars', filename);
    if (!fs.existsSync(avatarPath)) {
      throw new NotFoundException('Rasm topilmadi');
    }
    const contentType = filename.endsWith('.png')
      ? 'image/png'
      : filename.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(avatarPath);
  }

  private setTokenCookie(res: Response, token: string) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('access_token', token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 kun
      path: '/',
    });
    const csrfToken = randomBytes(24).toString('hex');
    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
}
