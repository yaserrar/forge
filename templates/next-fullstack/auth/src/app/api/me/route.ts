import { route } from '~/server/http/route';

/** The signed-in user (401 otherwise). */
export const GET = route({}, ({ user }) => user);
