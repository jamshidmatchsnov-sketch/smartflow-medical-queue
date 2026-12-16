import type {
  User,
  Doctor,
  Specialty,
  ServiceItem,
  Appointment,
  HospitalInfo,
  AuditLogItem,
  ScheduleTemplate,
  ScheduleException,
  AvailabilitySlot,
  QueueSnapshot,
  QueueTicketView,
  QueueStatus,
  SuperAdminDashboard,
  SuperAdminHospitalItem,
  HospitalStatus,
  WorkingHoursMap,
  HospitalExceptionItem,
  ClinicStaffItem,
  ClinicMonitoringData,
  StaffRecognitionItem,
  ReceptionTicketReceipt,
} from './types';

const API_BASE = '/api/v1';

export function isSuperAdminPortalPath(): boolean {
  return typeof window !== 'undefined' && window.location.pathname.startsWith('/super-admin');
}

function getStorageKey(): string {
  return isSuperAdminPortalPath()
    ? 'smartflow_super_admin_token'
    : 'smartflow_admin_token';
}

class AdminApiClient {
  setToken(token: string | null) {
    const key = getStorageKey();
    if (token) {
      localStorage.setItem(key, token);
    } else {
      localStorage.removeItem(key);
    }
  }

  getToken(): string | null {
    return localStorage.getItem(getStorageKey());
  }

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

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      let csrf = this.getCsrfToken();
      if (!csrf && !token) {
        try {
          await fetch(`${API_BASE}/auth/csrf`, { credentials: 'include' });
          csrf = this.getCsrfToken();
        } catch {
          // ignore
        }
      }
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
    }

    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include',
    });

    if (!res.ok) {
      let errorMsg = `Server xatosi: ${res.status}`;
      try {
        const data = await res.json();
        const rawMsg = data?.error?.message ?? data?.message;
        if (Array.isArray(rawMsg)) {
          errorMsg = rawMsg.join(', ');
        } else if (typeof rawMsg === 'string' && rawMsg.trim()) {
          errorMsg = rawMsg;
        }
      } catch {
        // ignore
      }
      const err = new Error(errorMsg);
      (err as any).status = res.status;
      throw err;
    }

    return res.json();
  }

  // ── Auth ──────────────────────────────────────────────────
  async getAuthConfig() {
    return this.request<{ provider: 'telegram' | 'mock' | 'sms'; botUsername: string; demoMode: boolean }>('/auth/config');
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
    portal?: 'patient' | 'staff';
  }) {
    const res = await this.request<{
      verified: boolean;
      message?: string;
      accessToken?: string;
      user?: User;
    }>('/auth/verification/verify', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.verified && res.accessToken) {
      this.setToken(res.accessToken);
    }
    return res;
  }

  async login(phone: string, password: string): Promise<{ accessToken: string; user: User }> {
    const res = await this.request<{ accessToken: string; user: User }>('/auth/login', {
      method: 'POST',
      headers: { 'X-Auth-Mode': 'bearer' },
      body: JSON.stringify({ phone, password }),
    });
    this.setToken(res.accessToken);
    return res;
  }

  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string; user: User }> {
    return this.request<{ message: string; user: User }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  async getMe(): Promise<User> {
    return this.request<User>('/auth/me');
  }

  async uploadMyAvatar(imageBase64: string): Promise<{ avatarUrl: string; user: User }> {
    return this.request<{ avatarUrl: string; user: User }>('/auth/me/avatar', {
      method: 'POST',
      body: JSON.stringify({ imageBase64 }),
    });
  }

  async logout() {
    try {
      await this.request('/auth/logout', {
        method: 'POST',
        headers: { 'X-Auth-Mode': 'bearer' },
      });
    } finally {
      this.setToken(null);
    }
  }

  // ── Appointments ──────────────────────────────────────────
  async getAllAppointments(date?: string): Promise<Appointment[]> {
    const q = date ? `?date=${date}` : '';
    return this.request<Appointment[]>(`/appointments${q}`);
  }

  async getDoctorAppointments(doctorId: string, date?: string): Promise<Appointment[]> {
    const q = date ? `?date=${date}` : '';
    return this.request<Appointment[]>(`/appointments/doctor/${doctorId}${q}`);
  }

  async createAppointment(data: {
    doctorId: string;
    patientId?: string;
    serviceId?: string;
    type: string;
    scheduledStart?: string;
    scheduledEnd?: string;
    notes?: string;
  }): Promise<Appointment> {
    return this.request<Appointment>('/appointments', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async cancelAppointment(id: string, cancelReason?: string): Promise<Appointment> {
    return this.request<Appointment>(`/appointments/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ cancelReason: cancelReason || 'Admin/Registrator tomonidan bekor qilindi' }),
    });
  }

  async rescheduleAppointment(
    id: string,
    scheduledStart: string,
    scheduledEnd: string,
    notes?: string,
  ): Promise<Appointment> {
    return this.request<Appointment>(`/appointments/${id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduledStart, scheduledEnd, notes }),
    });
  }

  // ── Doctors ───────────────────────────────────────────────
  async getDoctors(query?: { specialtyId?: string; search?: string }): Promise<{ data: Doctor[]; total: number }> {
    if (this.getToken() && !query?.specialtyId && !query?.search) {
      const list = await this.request<Doctor[]>('/doctors/clinic/list');
      return { data: list, total: list.length };
    }
    const params = new URLSearchParams();
    if (query?.specialtyId) params.append('specialtyId', query.specialtyId);
    if (query?.search) params.append('search', query.search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<{ data: Doctor[]; total: number }>(`/doctors${qs}`);
  }

  async getDoctorAvailability(doctorId: string, date: string): Promise<AvailabilitySlot[]> {
    return this.request<AvailabilitySlot[]>(`/doctors/${doctorId}/availability?date=${date}`);
  }

  async getSpecialties(): Promise<Specialty[]> {
    return this.request<Specialty[]>('/doctors/specialties');
  }

  async getDoctorScheduleTemplates(doctorId: string): Promise<ScheduleTemplate[]> {
    return this.request<ScheduleTemplate[]>(`/doctors/${doctorId}/schedule/templates`);
  }

  async upsertScheduleTemplate(
    doctorId: string,
    dto: {
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      slotDurationMinutes?: number;
      isActive?: boolean;
    },
  ): Promise<ScheduleTemplate> {
    return this.request<ScheduleTemplate>(`/doctors/${doctorId}/schedule/templates`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async deleteScheduleTemplate(doctorId: string, templateId: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(`/doctors/${doctorId}/schedule/templates/${templateId}`, {
      method: 'DELETE',
    });
  }

  async getDoctorScheduleExceptions(doctorId: string): Promise<ScheduleException[]> {
    return this.request<ScheduleException[]>(`/doctors/${doctorId}/schedule/exceptions`);
  }

  async addScheduleException(
    doctorId: string,
    dto: {
      exceptionDate: string;
      exceptionType: string;
      startTime?: string;
      endTime?: string;
      reason?: string;
    },
  ): Promise<ScheduleException> {
    return this.request<ScheduleException>(`/doctors/${doctorId}/schedule/exceptions`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async deleteScheduleException(doctorId: string, exceptionId: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(`/doctors/${doctorId}/schedule/exceptions/${exceptionId}`, {
      method: 'DELETE',
    });
  }

  // ── Services & Hospital ───────────────────────────────────
  async getHospital(): Promise<HospitalInfo> {
    if (this.getToken()) {
      return this.request<HospitalInfo>('/admin/hospital');
    }
    return this.request<HospitalInfo>('/hospital');
  }

  async updateHospital(data: Partial<HospitalInfo>): Promise<HospitalInfo> {
    return this.request<HospitalInfo>('/hospital', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async getServices(): Promise<ServiceItem[]> {
    if (this.getToken()) {
      return this.request<ServiceItem[]>('/admin/services');
    }
    return this.request<ServiceItem[]>('/services');
  }

  async createService(data: { nameUz: string; nameRu: string; durationMinutes?: number; price?: number }): Promise<ServiceItem> {
    return this.request<ServiceItem>('/services', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateService(
    id: string,
    data: { nameUz?: string; nameRu?: string; durationMinutes?: number; price?: number; isActive?: boolean },
  ): Promise<ServiceItem> {
    return this.request<ServiceItem>(`/services/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteService(id: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(`/services/${id}`, {
      method: 'DELETE',
    });
  }

  // ── Audit Logs ────────────────────────────────────────────
  async getAuditLogs(limit = 20): Promise<AuditLogItem[]> {
    return this.request<AuditLogItem[]>(`/admin/audit-logs?limit=${limit}`);
  }

  // ── Live Queue ────────────────────────────────────────────
  async getTodayQueues(doctorId?: string, date?: string): Promise<QueueSnapshot[]> {
    const params = new URLSearchParams();
    if (doctorId) params.set('doctorId', doctorId);
    if (date) params.set('date', date);
    const qs = params.toString();
    return this.request<QueueSnapshot[]>(`/queues/today${qs ? `?${qs}` : ''}`);
  }

  async getQueueForDoctor(doctorId: string, date?: string): Promise<QueueSnapshot> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return this.request<QueueSnapshot>(`/queues/doctor/${doctorId}${qs}`);
  }

  async getQueueSnapshot(queueId: string): Promise<QueueSnapshot> {
    return this.request<QueueSnapshot>(`/queues/${queueId}`);
  }

  async checkIn(
    queueId: string,
    dto: { patientId?: string; appointmentId?: string; ticketId?: string; idempotencyKey?: string },
  ): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot; checkedInCall?: boolean }> {
    return this.request(`/queues/${queueId}/check-in`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async callNext(queueId: string): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot }> {
    return this.request(`/queues/${queueId}/call-next`, {
      method: 'POST',
    });
  }

  async startTicket(queueId: string, ticketId: string): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot }> {
    return this.request(`/queues/${queueId}/tickets/${ticketId}/start`, {
      method: 'POST',
    });
  }

  async completeTicket(queueId: string, ticketId: string): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot }> {
    return this.request(`/queues/${queueId}/tickets/${ticketId}/complete`, {
      method: 'POST',
    });
  }

  async skipTicket(
    queueId: string,
    ticketId: string,
    dto: { reason?: string; autoRequeue?: boolean; idempotencyKey?: string } = {},
  ): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot; idempotent: boolean }> {
    return this.request(`/queues/${queueId}/tickets/${ticketId}/skip`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async requeueTicket(queueId: string, ticketId: string): Promise<{ ticket: QueueTicketView; snapshot: QueueSnapshot }> {
    return this.request(`/queues/${queueId}/tickets/${ticketId}/requeue`, {
      method: 'POST',
    });
  }

  async updateQueueStatus(
    queueId: string,
    dto: { status: QueueStatus; pausedReason?: string },
  ): Promise<QueueSnapshot> {
    return this.request<QueueSnapshot>(`/queues/${queueId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  async getPatients(search?: string): Promise<User[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.request<User[]>(`/users/patients${qs}`);
  }

  // ── Super Admin (C-FAZA) ──────────────────────────────────
  async getSuperAdminDashboard(): Promise<SuperAdminDashboard> {
    return this.request<SuperAdminDashboard>('/super-admin/dashboard');
  }

  async getSuperAdminHospitals(params?: { status?: string; search?: string }): Promise<SuperAdminHospitalItem[]> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return this.request<SuperAdminHospitalItem[]>(`/super-admin/hospitals${q ? `?${q}` : ''}`);
  }

  async createSuperAdminHospital(dto: {
    name: string;
    phone: string;
    stir?: string;
    address: string;
    latitude?: number;
    longitude?: number;
    region?: string;
    district?: string;
    email?: string;
    descriptionUz?: string;
    descriptionRu?: string;
    workingHours?: WorkingHoursMap;
    is24Hours?: boolean;
    specialtyIds?: string[];
    adminFirstName: string;
    adminLastName: string;
    adminPhone: string;
    adminLogin?: string;
    adminPassword?: string;
  }): Promise<{
    hospital: HospitalInfo;
    admin: User;
    temporaryPassword: string;
  }> {
    return this.request('/super-admin/hospitals', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async deleteSuperAdminHospital(id: string): Promise<{ deleted: boolean; id: string; name: string }> {
    return this.request(`/super-admin/hospitals/${id}`, {
      method: 'DELETE',
    });
  }

  async updateSuperAdminHospitalStatus(
    id: string,
    status: HospitalStatus,
    rejectionReason?: string,
  ): Promise<HospitalInfo> {
    return this.request<HospitalInfo>(`/super-admin/hospitals/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, rejectionReason }),
    });
  }

  async updateSuperAdminHospital(id: string, dto: Partial<HospitalInfo>): Promise<HospitalInfo> {
    return this.request<HospitalInfo>(`/super-admin/hospitals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  async getSuperAdminSpecialties(): Promise<Specialty[]> {
    return this.request<Specialty[]>('/super-admin/specialties');
  }

  async createSuperAdminSpecialty(dto: { nameUz: string; nameRu: string }): Promise<Specialty> {
    return this.request<Specialty>('/super-admin/specialties', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async updateSuperAdminSpecialty(
    id: string,
    dto: { nameUz?: string; nameRu?: string; isActive?: boolean },
  ): Promise<Specialty> {
    return this.request<Specialty>(`/super-admin/specialties/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  async deleteSuperAdminSpecialty(id: string): Promise<{ deleted: boolean; deactivated: boolean; id: string }> {
    return this.request(`/super-admin/specialties/${id}`, {
      method: 'DELETE',
    });
  }

  async getSuperAdminAuditLogs(limit = 100): Promise<AuditLogItem[]> {
    return this.request<AuditLogItem[]>(`/super-admin/audit-logs?limit=${limit}`);
  }

  // ── Clinic Admin Extensions (D-FAZA) ──────────────────────
  async getHospitalExceptions(): Promise<HospitalExceptionItem[]> {
    return this.request<HospitalExceptionItem[]>('/admin/hospital/exceptions');
  }

  async createHospitalException(dto: {
    exceptionDate: string;
    isClosed: boolean;
    openTime?: string;
    closeTime?: string;
    reason?: string;
  }): Promise<HospitalExceptionItem> {
    return this.request<HospitalExceptionItem>('/admin/hospital/exceptions', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async deleteHospitalException(id: string): Promise<{ success: boolean }> {
    return this.request(`/admin/hospital/exceptions/${id}`, {
      method: 'DELETE',
    });
  }

  async getClinicStaff(): Promise<ClinicStaffItem[]> {
    return this.request<ClinicStaffItem[]>('/admin/staff');
  }

  async createClinicDoctor(dto: {
    firstName: string;
    lastName: string;
    phone: string;
    specialtyId: string;
    roomNumber?: string;
    experienceYears?: number;
    bioUz?: string;
    bioRu?: string;
    workDays?: string[];
    startTime?: string;
    endTime?: string;
    slotDurationMinutes?: number;
    login?: string;
    password?: string;
  }): Promise<{ user: User; doctor: Doctor; temporaryPassword: string }> {
    return this.request('/admin/staff/doctor', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async createClinicRegistrar(dto: {
    firstName: string;
    lastName: string;
    phone: string;
    password?: string;
  }): Promise<{ user: User; temporaryPassword: string }> {
    return this.request('/admin/staff/registrar', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async createClinicDirector(dto: {
    firstName: string;
    lastName: string;
    phone: string;
    login?: string;
    password?: string;
  }): Promise<{ user: User; temporaryPassword: string }> {
    return this.request('/admin/staff/director', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async getClinicMonitoring(days = 30): Promise<ClinicMonitoringData> {
    return this.request<ClinicMonitoringData>(`/admin/monitoring?days=${days}`);
  }

  async createStaffRecognition(dto: {
    staffUserId: string;
    badgeType: 'EMPLOYEE_OF_MONTH' | 'BONUS' | 'APPRECIATION' | 'HIGH_EFFICIENCY';
    title: string;
    note?: string;
  }): Promise<StaffRecognitionItem> {
    return this.request<StaffRecognitionItem>('/admin/monitoring/recognitions', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async getMyRecognitions(): Promise<StaffRecognitionItem[]> {
    return this.request<StaffRecognitionItem[]>('/admin/monitoring/my-recognitions');
  }

  async registerReceptionWalkIn(dto: {
    firstName: string;
    lastName: string;
    phone: string;
    doctorId: string;
    serviceId?: string;
    paymentMethod: 'CASH' | 'CARD' | 'FREE';
    paymentAmount?: number;
    notes?: string;
  }): Promise<{ receipt: ReceptionTicketReceipt; snapshot: QueueSnapshot }> {
    return this.request('/queues/reception/walk-in', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  async getTodayReceptionTickets(date?: string): Promise<ReceptionTicketReceipt[]> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return this.request<ReceptionTicketReceipt[]>(`/queues/reception/today${qs}`);
  }

  async updateClinicStaffStatus(userId: string, status: 'ACTIVE' | 'INACTIVE'): Promise<User> {
    return this.request<User>(`/admin/staff/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  // ── Shifokor o'z profili (parolsiz) ───────────────────────
  async getMyDoctorProfile(): Promise<Doctor> {
    return this.request<Doctor>('/doctors/me/profile');
  }

  async updateMyDoctorProfile(dto: {
    firstName?: string;
    lastName?: string;
    roomNumber?: string;
    experienceYears?: number;
    bioUz?: string;
    bioRu?: string;
  }): Promise<Doctor> {
    return this.request<Doctor>('/doctors/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }
}

export const adminApi = new AdminApiClient();
