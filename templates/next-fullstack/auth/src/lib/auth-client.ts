// Browser side of Better Auth: sign in/up/out and the session hook. Calls this app's /api/auth/* routes.
import { adminClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({ plugins: [adminClient()] });
