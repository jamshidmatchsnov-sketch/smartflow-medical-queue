export interface NearbyHospitalItem {
  id: string;
  name: string;
  address: string;
  phone: string;
  descriptionUz?: string | null;
  descriptionRu?: string | null;
  region?: string | null;
  district?: string | null;
  lat: number;
  lng: number;
  distanceKm: number;
  isOpenNow: boolean;
  statusType: 'OPEN_24_7' | 'OPEN' | 'CLOSING_SOON' | 'CLOSED';
  statusLabel: string;
  statusLabelUz: string;
  statusLabelRu: string;
  closesAt: string | null;
  opensAt: string | null;
  is24Hours: boolean;
  isVerified: boolean;
  servicesCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  specialties: Array<{ id: string; nameUz: string; nameRu: string }>;
}

export interface LocationOption {
  region: string;
  district: string;
  lat: number;
  lng: number;
  clinicsCount: number;
}

export interface User {
  id: string;
  phone: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  role: 'PATIENT' | 'DOCTOR' | 'REGISTRAR' | 'HOSPITAL_ADMIN' | 'SUPER_ADMIN';
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  hospitalId?: string;
  mustChangePassword?: boolean;
  avatarUrl?: string | null;
}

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
  price: number;
}

export interface Doctor {
  id: string;
  userId: string;
  specialtyId: string;
  hospitalId: string;
  roomNumber: string;
  bioUz?: string;
  bioRu?: string;
  experienceYears?: number;
  isActive: boolean;
  user: {
    id: string;
    phone: string;
    fullName: string;
    avatarUrl?: string | null;
  };
  specialty: Specialty;
}

export interface AvailabilitySlot {
  localStartTime: string; // e.g. "09:00"
  localEndTime: string;   // e.g. "09:20"
  startTime: string;      // ISO 8601 UTC
  endTime: string;        // ISO 8601 UTC
}

export interface Appointment {
  id: string;
  hospitalId: string;
  doctorId: string;
  patientId: string;
  serviceId?: string;
  type: 'SCHEDULED' | 'EMERGENCY';
  scheduledStart: string;
  scheduledEnd: string;
  status: 'BOOKED' | 'SCHEDULED' | 'WAITING' | 'CALLED' | 'IN_PROGRESS' | 'SKIPPED' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED';
  notes?: string;
  cancelReason?: string;
  doctor?: Doctor;
  service?: ServiceItem;
  createdAt: string;
}

export interface HospitalInfo {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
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
  serverTimestamp: string;
}

