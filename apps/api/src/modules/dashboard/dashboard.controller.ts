import { Controller, Get } from '@nestjs/common';
import type { DashboardOverviewDto } from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/auth.types';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Any signed in person. Sections the role may not see are null. */
  @Get('overview')
  overview(@CurrentUser() user: AuthenticatedUser): Promise<DashboardOverviewDto> {
    return this.dashboard.overview(user);
  }
}
