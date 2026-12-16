export type VerificationProviderType = 'mock' | 'telegram' | 'sms';

export interface InitiateVerificationParams {
  phone?: string;
  ipAddress?: string;
  consentAccepted?: boolean;
}

export interface InitiateVerificationResult {
  provider: VerificationProviderType;
  message: string;
  token?: string;
  botUrl?: string;
  botUsername?: string;
  mockCode?: string;
  expiresInSeconds: number;
}

export interface VerifyParams {
  token?: string;
  code?: string;
  phone?: string;
  fullName?: string;
  consentAccepted?: boolean;
}

export interface VerifyResult {
  verified: boolean;
  phone: string;
  telegramUserId?: string;
  consentAcceptedAt?: Date;
  message?: string;
}

export interface PhoneVerificationProvider {
  readonly name: VerificationProviderType;
  initiate(params: InitiateVerificationParams): Promise<InitiateVerificationResult>;
  verify(params: VerifyParams): Promise<VerifyResult>;
}

