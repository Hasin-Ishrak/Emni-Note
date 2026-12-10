import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SSE_METADATA } from '@nestjs/common/constants';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import { notices } from '@emni/shared';
import { NOTICE_KEY } from '../decorators/notice.decorator';

interface PaginatedShape {
  items: unknown[];
  pageInfo: unknown;
}

function isPaginated(value: unknown): value is PaginatedShape {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as PaginatedShape).items) &&
    typeof (value as PaginatedShape).pageInfo === 'object'
  );
}

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    if (this.reflector.get<unknown>(SSE_METADATA, handler)) {
      return next.handle();
    }
    const noticeCode = this.reflector.get<string | undefined>(NOTICE_KEY, handler);

    return next.handle().pipe(
      map((payload) => {
        const response = context.switchToHttp().getResponse<Response>();
        if (response.statusCode === 204 || payload === undefined || payload === null) {
          return payload;
        }

        const notice = noticeCode
          ? {
              code: noticeCode,
              tone: notices[noticeCode as keyof typeof notices]?.tone ?? 'success',
              text: notices[noticeCode as keyof typeof notices]?.user ?? '',
            }
          : undefined;

        if (isPaginated(payload)) {
          return {
            data: payload.items,
            pageInfo: payload.pageInfo,
            ...(notice ? { notice } : {}),
          };
        }

        return { data: payload, ...(notice ? { notice } : {}) };
      }),
    );
  }
}
