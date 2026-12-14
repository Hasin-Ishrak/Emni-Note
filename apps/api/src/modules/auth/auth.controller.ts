import { randomBytes } from 'node:crypto';
import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type LoginInput,
  type PasswordChangedDto,
  type PublicUserDto,
  type RegisterInput,
  type UpdateProfileInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AllowWhileBanned } from '../../common/decorators/allow-while-banned.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { TokenService } from '../../common/security/token.service';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuthService, type RequestMeta } from './auth.service';
import {
  accessCookieOptions,
  clearSessionCookies,
  setCsrfCookie,
  setSessionCookies,
  type CookieConfig,
} from './cookies';

function requestMeta(request: Request): RequestMeta {
  return {
    ip: request.ip ?? null,
    userAgent: request.header('user-agent') ?? null,
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicUserDto> {
    const session = await this.auth.register(body, requestMeta(request));
    setSessionCookies(response, session.tokens, this.cookieConfig());
    return session.user;
  }

  @Public()
  @AllowWhileBanned()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicUserDto> {
    const session = await this.auth.login(body, requestMeta(request));
    setSessionCookies(response, session.tokens, this.cookieConfig());
    return session.user;
  }

  @Public()
  @AllowWhileBanned()
  @Post('refresh')
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicUserDto> {
    const session = await this.auth.refresh(
      request.cookies?.[REFRESH_COOKIE],
      requestMeta(request),
    );
    setSessionCookies(response, session.tokens, this.cookieConfig());
    return session.user;
  }

  @AllowWhileBanned()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(user, request.cookies?.[REFRESH_COOKIE]);
    clearSessionCookies(response, this.cookieConfig());
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): Promise<PublicUserDto> {
    return this.auth.me(user.id);
  }

  @AllowWhileBanned()
  @Patch('me')
  @Notice('PROFILE_UPDATED')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<PublicUserDto> {
    return this.auth.updateProfile(user, body);
  }

  @AllowWhileBanned()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch('password')
  @Notice('PASSWORD_CHANGED')
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PasswordChangedDto> {
    const { accessToken, refreshToken, ...result } = await this.auth.changePassword(
      user,
      body,
      request.cookies?.[REFRESH_COOKIE],
      requestMeta(request),
    );
    // Older tokens are refused from now on; this session gets fresh ones.
    if (refreshToken) {
      setSessionCookies(response, { accessToken, refreshToken }, this.cookieConfig());
    } else {
      response.cookie(ACCESS_COOKIE, accessToken, accessCookieOptions(this.cookieConfig()));
    }
    return result;
  }

  @Public()
  @AllowWhileBanned()
  @Get('csrf')
  csrf(@Res({ passthrough: true }) response: Response): { csrfToken: string } {
    const csrfToken = randomBytes(32).toString('base64url');
    setCsrfCookie(response, csrfToken, this.cookieConfig());
    return { csrfToken };
  }

  private cookieConfig(): CookieConfig {
    return {
      secure: this.config.get<string>('COOKIE_SECURE') === 'true',
      ...(this.config.get<string>('COOKIE_DOMAIN')
        ? { domain: this.config.get<string>('COOKIE_DOMAIN') }
        : {}),
      accessMaxAgeMs: this.tokens.accessTtlSeconds * 1000,
      refreshMaxAgeMs: this.tokens.refreshTtlSeconds * 1000,
    };
  }
}
