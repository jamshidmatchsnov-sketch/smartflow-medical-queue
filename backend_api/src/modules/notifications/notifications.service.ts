import { Injectable, NotFoundException, ForbiddenException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Notification } from './notification.entity';
import { DbContextService } from '../../database/db-context.service';

export interface CreateNotificationInput {
  userId: string;
  hospitalId?: string;
  type: string;
  titleUz: string;
  titleRu: string;
  bodyUz: string;
  bodyRu: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepoFallback: Repository<Notification>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get notificationRepo(): Repository<Notification> {
    return this.dbContext
      ? this.dbContext.getRepository(Notification, this.notificationRepoFallback)
      : this.notificationRepoFallback;
  }

  async createNotification(
    input: CreateNotificationInput,
    em?: EntityManager,
  ): Promise<Notification> {
    const repo = em ? em.getRepository(Notification) : this.notificationRepo;
    const entity = repo.create({
      userId: input.userId,
      hospitalId: input.hospitalId,
      type: input.type,
      titleUz: input.titleUz,
      titleRu: input.titleRu,
      bodyUz: input.bodyUz,
      bodyRu: input.bodyRu,
      isRead: false,
    });
    return repo.save(entity);
  }

  async findMyNotifications(userId: string, limit = 50): Promise<Notification[]> {
    return this.notificationRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async markAsRead(id: string, userId: string): Promise<Notification> {
    const notification = await this.notificationRepo.findOne({ where: { id } });
    if (!notification) {
      throw new NotFoundException('Bildirishnoma topilmadi');
    }
    if (notification.userId !== userId) {
      throw new ForbiddenException('Siz bu bildirishnomaga kira olmaysiz');
    }
    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      return this.notificationRepo.save(notification);
    }
    return notification;
  }
}

