import type { CookieOptions, Response } from 'express';
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '@emni/shared';

export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export interface CookieConfig {
  secure: boolean;
  domain?: string;
  accessMaxAgeMs: number;
  refreshMaxAgeMs: number;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

function withDomain(config: CookieConfig): Pick<CookieOptions, 'domain'> {
  return config.domain ? { domain: config.domain } : {};
}

export function accessCookieOptions(config: CookieConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secure,
    path: '/',
    maxAge: config.accessMaxAgeMs,
    ...withDomain(config),
  };
}

export function refreshCookieOptions(config: CookieConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secure,
    path: REFRESH_COOKIE_PATH,
    maxAge: config.refreshMaxAgeMs,
    ...withDomain(config),
  };
}

export function csrfCookieOptions(config: CookieConfig): CookieOptions {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.secure,
    path: '/',
    maxAge: config.refreshMaxAgeMs,
    ...withDomain(config),
  };
}

/** Express clears cookies by path, so drop maxAge but keep path/domain/secure/sameSite in sync. */
function clearOptions(options: CookieOptions): CookieOptions {
  const { maxAge: _maxAge, expires: _expires, ...rest } = options;
  return rest;
}

export function setSessionCookies(
  response: Response,
  tokens: SessionTokens,
  config: CookieConfig,
): void {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, accessCookieOptions(config));
  response.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions(config));
}

export function clearSessionCookies(response: Response, config: CookieConfig): void {
  response.clearCookie(ACCESS_COOKIE, clearOptions(accessCookieOptions(config)));
  response.clearCookie(REFRESH_COOKIE, clearOptions(refreshCookieOptions(config)));
}

export function setCsrfCookie(response: Response, token: string, config: CookieConfig): void {
  response.cookie(CSRF_COOKIE, token, csrfCookieOptions(config));
}
