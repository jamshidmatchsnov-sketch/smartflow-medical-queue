import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { QueuesService } from './queues.service';
import { getTashkentDateString } from './queue-snapshot.service';
import { QueueStatus, UserRole } from '../../common/enums';

describe('QueuesService (Unit)', () => {
  let service: QueuesService;
  const mockQueueRepo = { findOne: vi.fn() };
  const mockTicketRepo = { findOne: vi.fn(), createQueryBuilder: vi.fn() };
  const mockEventRepo = { findOne: vi.fn() };
  const mockDoctorRepo = { findOne: vi.fn(), find: vi.fn() };
  const mockAppointmentRepo = { findOne: vi.fn() };
  const mockUserRepo = { findOne: vi.fn() };
  const mockSnapshotService = { getSnapshot: vi.fn(), getDoctorSlotDuration: vi.fn() };
  const mockOutboxService = { createEvent: vi.fn() };
  const mockGateway = {
    emitTicketUpdated: vi.fn(),
    emitAppointmentUpdated: vi.fn(),
    emitPatientCalled: vi.fn(),
    emitQueueReordered: vi.fn(),
    broadcastQueueSnapshot: vi.fn(),
  };
  const mockConfigService = { get: vi.fn((_k: string, def: any) => def) };
  const mockDataSource = { query: vi.fn(), transaction: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new QueuesService(
      mockQueueRepo as any,
      mockTicketRepo as any,
      mockEventRepo as any,
      mockDoctorRepo as any,
      mockAppointmentRepo as any,
      mockUserRepo as any,
      mockSnapshotService as any,
      mockOutboxService as any,
      mockGateway as any,
      mockConfigService as any,
      mockDataSource as any,
    );
  });

  it('getTashkentDateString Asia/Tashkent YYYY-MM-DD qaytarishi kerak', () => {
    // 2026-11-25 20:00 UTC => 2026-11-26 01:00 Tashkent (+05:00)
    const utcLate = new Date('2026-11-25T20:00:00.000Z');
    expect(getTashkentDateString(utcLate)).toBe('2026-11-26');
  });

  it('boshqa shifokorning navbatini ko\'rmoqchi bo\'lgan doctor 403 Forbidden olishi kerak', async () => {
    mockQueueRepo.findOne.mockResolvedValue({
      id: 'q-1',
      doctorId: 'doc-1',
      status: QueueStatus.ACTIVE,
    });
    mockDoctorRepo.findOne.mockResolvedValue({
      id: 'doc-2',
      userId: 'user-doc-2',
    });

    await expect(
      service.getQueueSnapshot('q-1', { id: 'user-doc-2', role: UserRole.DOCTOR }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('o\'z navbatini ko\'rmoqchi bo\'lgan doctor snapshot olishi kerak', async () => {
    mockQueueRepo.findOne.mockResolvedValue({
      id: 'q-1',
      doctorId: 'doc-1',
      status: QueueStatus.ACTIVE,
    });
    mockDoctorRepo.findOne.mockResolvedValue({
      id: 'doc-1',
      userId: 'user-doc-1',
    });
    mockSnapshotService.getSnapshot.mockResolvedValue({
      queueId: 'q-1',
      waitingCount: 3,
    });

    const snap = await service.getQueueSnapshot('q-1', {
      id: 'user-doc-1',
      role: UserRole.DOCTOR,
    });
    expect(snap.queueId).toBe('q-1');
    expect(snap.waitingCount).toBe(3);
  });

  it('getTodayQueuesForUser patient uchun faqat o\'z faol navbatlarini qaytarishi kerak', async () => {
    const qb = {
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue([{ queueId: 'q-1' }, { queueId: 'q-1' }]),
    };
    mockTicketRepo.createQueryBuilder.mockReturnValue(qb);
    mockSnapshotService.getSnapshot.mockResolvedValue({ queueId: 'q-1', myTicket: { position: 2 } });

    const result = await service.getTodayQueuesForUser(
      { id: 'patient-1', role: UserRole.PATIENT },
      undefined,
      '2026-11-26',
    );
    expect(result).toHaveLength(1);
    expect(mockSnapshotService.getSnapshot).toHaveBeenCalledTimes(1);
  });
});

