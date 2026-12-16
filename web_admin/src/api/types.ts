export interface User {
  id: string;
  phone: string;
  login?: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  role: 'PATIENT' | 'DOCTOR' | 'REGISTRAR' | 'DIRECTOR' | 'HOSPITAL_ADMIN' | 'SUPER_ADMIN';
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  hospitalId?: string;
  mustChangePassword?: boolean;
}

export interface DayWorkingHours {
  open: string;
  close: string;
  closed?: boolean;
}

export type WeekdayKey =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

export type WorkingHoursMap = Partial<Record<WeekdayKey, DayWorkingHours>>;

export type HospitalStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export interface Specialty {
  id: string;
  nameUz: string;
  nameRu: string;
  isActive: boolean;
}

export interface ServiceItem {
  id: string;
  nameUz: string;
  nameRu: string;
  durationMinutes: number;
  price?: number | null;
  isActive?: boolean;
}

export interface Doctor {
  id: string;
  userId: string;
  specialtyId: string;
  hospitalId: string;
  roomNumber?: string;
  bioUz?: string;
  bioRu?: string;
  experienceYears?: number;
  isActive: boolean;
  user: {
    id: string;
    phone: string;
    fullName: string;
    avatarUrl?: string | null;
    status?: string;
  };
  specialty: Specialty;
}

export interface Appointment {
  id: string;
  hospitalId: string;
  doctorId: string;
  patientId: string;
  serviceId?: string;
  type: 'SCHEDULED' | 'EMERGENCY' | 'WALK_IN_QUEUE' | 'FOLLOW_UP';
  scheduledStart: string;
  scheduledEnd: string;
  status:
    | 'SCHEDULED'
    | 'BOOKED'
    | 'WAITING'
    | 'CALLED'
    | 'IN_PROGRESS'
    | 'SKIPPED'
    | 'COMPLETED'
    | 'CANCELLED'
    | 'RESCHEDULED';
  notes?: string;
  cancelReason?: string;
  doctor?: Doctor;
  service?: ServiceItem;
  patient?: {
    id: string;
    fullName: string;
    phone: string;
  };
  createdAt: string;
}

export interface HospitalInfo {
  id: string;
  name: string;
  stir?: string;
  status?: HospitalStatus;
  rejectionReason?: string;
  verificationMethod?: 'HUJJAT' | 'TELEFON' | 'JOYIDA';
  createdBySuperAdmin?: boolean;
  address?: string;
  phone?: string;
  email?: string;
  descriptionUz?: string;
  descriptionRu?: string;
  latitude?: number | null;
  longitude?: number | null;
  region?: string;
  district?: string;
  workingHours?: WorkingHoursMap;
  is24Hours?: boolean;
  isActive?: boolean;
  specialties?: Array<{ id: string; nameUz: string; nameRu: string }>;
  specialtyIds?: string[];
  createdAt?: string;
}

export interface SuperAdminHospitalItem extends HospitalInfo {
  admin?: {
    id: string;
    fullName: string;
    firstName?: string;
    lastName?: string;
    phone: string;
    login?: string;
    status: string;
    mustChangePassword?: boolean;
  } | null;
  doctorsCount: number;
  appointmentsCount: number;
}

export interface SuperAdminDashboard {
  clinics: {
    total: number;
    ACTIVE: number;
    PENDING: number;
    SUSPENDED: number;
    REJECTED: number;
  };
  patientsCount: number;
  appointmentsCount: number;
  doctorsCount: number;
  specialtiesCount: number;
}

export interface HospitalExceptionItem {
  id: string;
  hospitalId: string;
  exceptionDate: string;
  isClosed: boolean;
  openTime?: string | null;
  closeTime?: string | null;
  reason?: string | null;
}

export interface ClinicStaffItem {
  id: string;
  phone: string;
  login?: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  role: 'DOCTOR' | 'REGISTRAR' | 'DIRECTOR' | 'HOSPITAL_ADMIN';
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  mustChangePassword?: boolean;
  doctor?: {
    id: string;
    roomNumber?: string;
    experienceYears?: number;
    specialty?: { id: string; nameUz: string; nameRu: string };
  } | null;
}

export interface MonitoringDepartmentItem {
  specialtyId: string;
  nameUz: string;
  nameRu: string;
  activeDoctorsCount: number;
  patientsCount: number;
  completedCount: number;
  waitingNowCount: number;
  sharePercent: number;
  patientsPerDoctor: number;
  needsMoreDoctors: boolean;
  recommendationLevel: 'CRITICAL' | 'WARNING' | 'OPTIMAL';
  recommendationUz: string;
  recommendationRu: string;
}

export interface MonitoringDoctorItem {
  rank: number;
  doctorId: string;
  userId: string;
  fullName: string;
  avatarUrl?: string | null;
  phone: string;
  roomNumber: string;
  isActive: boolean;
  specialtyNameUz: string;
  specialtyNameRu: string;
  totalVisits: number;
  completedCount: number;
  waitingNowCount: number;
  skippedOrCancelledCount: number;
  completionRate: number;
  revenueGenerated: number;
  recognitionsCount: number;
  efficiencyScore: number;
}

export interface StaffRecognitionItem {
  id: string;
  staffUserId?: string;
  staffFullName?: string;
  staffRole?: string;
  createdByFullName: string;
  badgeType: 'EMPLOYEE_OF_MONTH' | 'BONUS' | 'APPRECIATION' | 'HIGH_EFFICIENCY' | string;
  title: string;
  note?: string | null;
  createdAt: string;
}

export interface ClinicMonitoringData {
  hospital: {
    id: string;
    name: string;
    address?: string;
    status?: string;
  };
  summary: {
    periodDays: number;
    totalAppointments: number;
    completedCount: number;
    completionRate: number;
    waitingNowCount: number;
    cancelledOrSkippedCount: number;
    avgWaitMinutes: number;
    totalRevenue: number;
    cashRevenue: number;
    cardRevenue: number;
    paidCount: number;
    activeDoctorsCount: number;
    totalStaffCount: number;
    departmentsNeedingDoctors: number;
  };
  departments: MonitoringDepartmentItem[];
  doctorPerformance: MonitoringDoctorItem[];
  recognitions: StaffRecognitionItem[];
}

export interface ReceptionTicketReceipt {
  ticketId: string;
  appointmentId: string;
  queueId: string;
  position: number;
  ticketLabel: string;
  status?: string;
  patientsAhead: number;
  estimatedWaitMinutes: number;
  hospitalName: string;
  hospitalAddress: string;
  hospitalPhone: string;
  patientFullName: string;
  patientPhone: string;
  doctorFullName: string;
  roomNumber: string;
  specialtyNameUz: string;
  specialtyNameRu: string;
  serviceNameUz: string;
  serviceNameRu: string;
  paymentAmount: number;
  paymentMethod: 'CASH' | 'CARD' | 'FREE' | string;
  paymentStatus: 'PAID' | 'FREE' | 'UNPAID' | string;
  issuedAt: string;
}

export interface AuditLogItem {
  id: string;
  action: string;
  resource?: string;
  resourceId?: string;
  actorId?: string;
  actorRole?: string;
  hospitalId?: string;
  actor?: { id: string; fullName: string; role: string } | null;
  hospital?: { id: string; name: string } | null;
  createdAt: string;
  details?: Record<string, any> | null;
}

export interface ScheduleTemplate {
  id: string;
  doctorId: string;
  dayOfWeek: number | string;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  isActive: boolean;
}

export interface ScheduleException {
  id: string;
  doctorId: string;
  exceptionDate: string;
  exceptionType: 'DAY_OFF' | 'BREAK' | 'SHORT_DAY' | 'EXTRA_WORKING' | 'CUSTOM_HOURS';
  startTime?: string;
  endTime?: string;
  reason?: string;
}

export interface AvailabilitySlot {
  start: string;
  end: string;
  startTime?: string;
  endTime?: string;
  localStartTime?: string;
  localEndTime?: string;
  available?: boolean;
}

export type QueueStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED';
export type TicketStatus = 'WAITING' | 'CALLED' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED';

export interface QueueTicketView {
  id: string;
  queueId: string;
  appointmentId?: string | null;
  patientId?: string;
  position: number;
  status: TicketStatus;
  calledAt?: string | null;
  checkedInAt?: string | null;
  completedAt?: string | null;
  skipCount: number;
  createdAt: string;
  patient?: {
    id: string;
    fullName: string;
    phone: string;
  };
}

export interface QueueSnapshot {
  queueId: string;
  hospitalId: string;
  doctorId: string;
  serviceDate: string;
  status: QueueStatus;
  pausedAt?: string | null;
  pausedReason?: string | null;
  slotDurationMinutes: number;
  doctor?: {
    id: string;
    userId: string;
    roomNumber?: string | null;
    fullName: string;
    specialtyNameUz?: string;
    specialtyNameRu?: string;
  };
  currentTicket: QueueTicketView | null;
  waitingPositions: number[];
  waitingCount: number;
  completedCount: number;
  myTicket?: (QueueTicketView & { patientsAhead: number; estimatedWaitMinutes: number }) | null;
  tickets?: QueueTicketView[];
  serverTimestamp: string;
}
