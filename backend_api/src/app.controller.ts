import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('app')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Tizim holatini tekshirish (Health check)' })
  @ApiResponse({ status: 200, description: 'Tizim ishchi holatda' })
  getHello(): string {
    return this.appService.getHello();
  }
}
