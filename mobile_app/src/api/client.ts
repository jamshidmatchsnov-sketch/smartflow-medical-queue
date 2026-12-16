import type {
  User,
  Doctor,
  Specialty,
  ServiceItem,
  AvailabilitySlot,
  Appointment,
  HospitalInfo,
  NearbyHospitalItem,
  LocationOption,
  QueueSnapshot,
  QueueTicketView,
} from './types';

const API_BASE = '/api/v1';

class ApiClient {
  private getCsrfToken(): string | null {
    const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const csrf = this.getCsrfToken();
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
    }

    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include',
    });

    if (res.status === 401) {
      const err = new Error('Autentifikatsiya talab qilinadi');
      (err as any).status = 401;
      throw err;
    }

    if (!res.ok) {
      let errorMsg = `Server xatosi: ${res.status}`;
      try {
        const data = await res.json();
        if (Array.isArray(data.message)) {
          errorMsg = data.message.join(', ');
        } else {
          errorMsg = data.message || errorMsg;
        }
      } catch {
        // ignore parse error
      }
      const err = new Error(errorMsg);
      (err as any).status = res.status;
      throw err;
    }

    const text = await res.text();
    if (!text) return {} as T;
    return JSON.parse(text);
  }

  // ── Auth ──────────────────────────────────────────────────
  async getAuthConfig() {
    return this.request<{ provider: 'telegram' | 'mock' | 'sms'; botUsername: string; demoMode: boolean }>('/auth/config');
  }

  async startRegistration(params: {
    firstName: string;
    lastName: string;
    phone: string;
    consentAccepted: boolean;
  }) {
    return this.request<{
      sessionToken: string;
      botUrl: string;
      botUsername: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
      message: string;
    }>('/auth/register/start', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async startLogin(params: { phone: string }) {
    return this.request<{
      sessionToken: string;
      botUrl: string;
      botUsername: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
      message: string;
    }>('/auth/login/start', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async startPasswordReset(params: { phone: string }) {
    return this.request<{
      sessionToken: string;
      botUrl: string;
      botUsername: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
      message: string;
    }>('/auth/password-reset/start', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async patientLogin(params: {
    firstName: string;
    lastName: string;
    password: string;
    phone?: string;
  }) {
    return this.request<{ accessToken: string; user: User }>('/auth/patient/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async setupPatientPassword(params: {
    firstName?: string;
    lastName?: string;
    newPassword?: string;
    currentPassword?: string;
  }) {
    return this.request<{ message: string; user: User }>('/auth/patient/setup-password', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async getSessionStatus(token: string) {
    return this.request<{
      status: string;
      codeSent: boolean;
      expiresAt?: string;
    }>(`/auth/session/${encodeURIComponent(token)}/status`);
  }

  async resendCode(params: { phone: string; sessionToken?: string }) {
    return this.request<{ message: string; resendCooldownSeconds: number }>('/auth/resend', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async verifyTelegramCode(params: {
    phone: string;
    code: string;
    sessionToken?: string;
  }) {
    return this.request<{ accessToken: string; user: User }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async initiateVerification(params: { phone?: string; consentAccepted?: boolean }) {
    return this.request<{
      provider: 'telegram' | 'mock' | 'sms';
      message: string;
      token?: string;
      botUrl?: string;
      botUsername?: string;
      mockCode?: string;
      expiresInSeconds: number;
    }>('/auth/verification/initiate', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async verifyVerification(params: {
    token?: string;
    code?: string;
    phone?: string;
    fullName?: string;
    consentAccepted?: boolean;
  }) {
    return this.request<{
      verified: boolean;
      message?: string;
      accessToken?: string;
      user?: User;
    }>('/auth/verification/verify', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async requestOtp(phone: string) {
    return this.request<{ message: string; phone: string; mockCode?: string }>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async verifyOtp(phone: string, code: string, fullName?: string) {
    return this.request<{ accessToken: string; user: User }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code, fullName }),
    });
  }

  async getMe(): Promise<User> {
    return this.request<User>('/auth/me');
  }

  async logout() {
    return this.request('/auth/logout', { method: 'POST' });
  }

  // ── Public / Hospital ─────────────────────────────────────
  async getHospital(): Promise<HospitalInfo> {
    return this.request<HospitalInfo>('/hospital');
  }

  async getNearbyHospitals(params: {
    lat: number;
    lng: number;
    specialtyId?: string;
    radiusKm?: number;
    openNow?: boolean;
    limit?: number;
    page?: number;
  }): Promise<{ data: NearbyHospitalItem[]; total: number; page: number; limit: number; radiusKm: number }> {
    const q = new URLSearchParams();
    q.append('lat', String(params.lat));
    q.append('lng', String(params.lng));
    if (params.specialtyId) q.append('specialtyId', params.specialtyId);
    if (params.radiusKm) q.append('radiusKm', String(params.radiusKm));
    if (params.openNow) q.append('openNow', 'true');
    if (params.limit) q.append('limit', String(params.limit));
    if (params.page) q.append('page', String(params.page));
    return this.request(`/hospitals/nearby?${q.toString()}`);
  }

  async getHospitalLocations(): Promise<LocationOption[]> {
    return this.request<LocationOption[]>('/hospitals/locations');
  }

  async getServices(hospitalId?: string): Promise<ServiceItem[]> {
    const queryStr = hospitalId ? `?hospitalId=${encodeURIComponent(hospitalId)}` : '';
    return this.request<ServiceItem[]>(`/services${queryStr}`);
  }

  // ── Doctors ───────────────────────────────────────────────
  async getSpecialties(): Promise<Specialty[]> {
    return this.request<Specialty[]>('/doctors/specialties');
  }

  async getDoctors(params?: {
    specialtyId?: string;
    search?: string;
    hospitalId?: string;
  }): Promise<{ data: Doctor[]; total: number }> {
    const q = new URLSearchParams();
    if (params?.specialtyId) q.append('specialtyId', params.specialtyId);
    if (params?.search) q.append('search', params.search);
    if (params?.hospitalId) q.append('hospitalId', params.hospitalId);
    const queryStr = q.toString() ? `?${q.toString()}` : '';
    return this.request<{ data: Doctor[]; total: number }>(`/doctors${queryStr}`);
  }

  async getDoctor(id: string): Promise<Doctor> {
    return this.request<Doctor>(`/doctors/${id}`);
  }

  async getAvailability(doctorId: string, date: string): Promise<AvailabilitySlot[]> {
    return this.request<AvailabilitySlot[]>(`/doctors/${doctorId}/availability?date=${date}`);
  }

  // ── Appointments ──────────────────────────────────────────
  async createAppointment(data: {
    doctorId: string;
    serviceId?: string;
    scheduledStart: string;
    scheduledEnd: string;
    notes?: string;
  }): Promise<Appointment> {
    return this.request<Appointment>('/appointments', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        type: 'SCHEDULED',
      }),
    });
  }

  async getMyAppointments(): Promise<Appointment[]> {
    return this.request<Appointment[]>('/appointments/my');
  }

  async cancelAppointment(id: string, cancelReason?: string): Promise<Appointment> {
    return this.request<Appointment>(`/appointments/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ cancelReason }),
    });
  }

  async rescheduleAppointment(id: string, data: {
    scheduledStart: string;
    scheduledEnd: string;
    notes?: string;
  }): Promise<Appointment> {
    return this.request<Appointment>(`/appointments/${id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  // ── Live Queue ────────────────────────────────────────────
  async getMyQueues(date?: string): Promise<QueueSnapshot[]> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return this.request<QueueSnapshot[]>(`/queues/my${qs}`);
  }

  async getQueueSnapshot(queueId: string): Promise<QueueSnapshot> {
    return this.request<QueueSnapshot>(`/queues/${queueId}`);
  }

  async getQueueForDoctor(doctorId: string, date?: string): Promise<QueueSnapshot> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return this.request<QueueSnapshot>(`/queues/doctor/${doctorId}${qs}`);
  }

  async checkInToQueue(
    queueId: string,
    dto: { appointmentId?: string; ticketId?: string; idempotencyKey?: string } = {},
  ): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot; checkedInCall?: boolean }> {
    return this.request(`/queues/${queueId}/check-in`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }
}

export const api = new ApiClient();
