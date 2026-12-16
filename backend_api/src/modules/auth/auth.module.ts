import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { OtpCode } from './otp-code.entity';
import { VerificationToken } from './verification-token.entity';
import { User } from '../users/user.entity';
import { UsersModule } from '../users/users.module';
import { JwtStrategy } from './strategies/jwt.strategy';
import { MockVerificationProvider } from './providers/mock-verification.provider';
import { TelegramVerificationProvider } from './providers/telegram-verification.provider';
import { SmsVerificationProvider } from './providers/sms-verification.provider';
import { VerificationProviderFactory } from './providers/verification-provider.factory';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OtpCode, VerificationToken, User]),
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'dev_jwt_secret_fallback_key'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '15m') as any,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    MockVerificationProvider,
    TelegramVerificationProvider,
    SmsVerificationProvider,
    VerificationProviderFactory,
    TelegramBotService,
  ],
  exports: [
    AuthService,
    JwtModule,
    PassportModule,
    VerificationProviderFactory,
    TelegramVerificationProvider,
    TelegramBotService,
  ],
})
export class AuthModule {}
