import 'server-only';
import type { Project } from '~/generated/prisma/client';
import type { ProjectDto } from '~/types/project';

/** Prisma row → DTO: only what the client may see, dates as ISO strings. */
export const presentProject = (row: Project): ProjectDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
