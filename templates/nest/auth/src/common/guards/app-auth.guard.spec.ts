import { type ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthService } from '@thallesp/nestjs-better-auth';
import type { Auth } from '../../auth/auth.js';
import { Public, Roles } from '../decorators/auth.decorators.js';
import { AppAuthGuard } from './app-auth.guard.js';

class Routes {
  @Public()
  open() {}

  closed() {}

  @Roles('admin')
  adminOnly() {}
}

function contextFor(handler: keyof Routes, request: object = { headers: {} }): ExecutionContext {
  return {
    getHandler: () => Routes.prototype[handler],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const guardWith = (session: unknown) =>
  new AppAuthGuard(new Reflector(), { api: { getSession: async () => session } } as unknown as AuthService<Auth>);

const sessionOf = (role: string) => ({ user: { id: 'u1', email: 'ada@example.com', role }, session: { id: 's1' } });

describe('AppAuthGuard', () => {
  it('lets @Public() routes through without a session', async () => {
    await expect(guardWith(null).canActivate(contextFor('open'))).resolves.toBe(true);
  });

  it('refuses other routes without a session (401)', async () => {
    await expect(guardWith(null).canActivate(contextFor('closed'))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the session to the request', async () => {
    const request = { headers: {} };
    await expect(guardWith(sessionOf('member')).canActivate(contextFor('closed', request))).resolves.toBe(true);
    expect(request).toMatchObject({ session: { user: { id: 'u1' } } });
  });

  it('checks @Roles() (403 for another role)', async () => {
    await expect(guardWith(sessionOf('member')).canActivate(contextFor('adminOnly'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(guardWith(sessionOf('admin')).canActivate(contextFor('adminOnly'))).resolves.toBe(true);
  });
});
