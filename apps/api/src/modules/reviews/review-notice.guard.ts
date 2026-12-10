import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { NOTICE_KEY } from '../../common/decorators/notice.decorator';

interface ReviewBody {
  decision?: string;
}

/**
 * The response interceptor reads the notice code before the handler runs, so the
 * approve/decline notice is chosen here, from the request body, before that read.
 */
@Injectable()
export class ReviewNoticeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const body = request.body as ReviewBody | undefined;
    const code = body?.decision === 'DECLINED' ? 'NOTE_DECLINED' : 'NOTE_APPROVED';
    Reflect.defineMetadata(NOTICE_KEY, code, context.getHandler());
    return true;
  }
}
