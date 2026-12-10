import { SetMetadata } from '@nestjs/common';
import type { NoticeCode } from '@emni/shared';

export const NOTICE_KEY = 'notice';
export const Notice = (code: NoticeCode): MethodDecorator => SetMetadata(NOTICE_KEY, code);
