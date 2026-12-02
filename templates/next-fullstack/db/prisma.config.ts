import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ quiet: true }); // .env → process.env (values already set in the environment win)

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_URL'] },
});
