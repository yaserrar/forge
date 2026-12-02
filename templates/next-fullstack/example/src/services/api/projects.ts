import type { ListProjectsInput, ProjectBody, ProjectPatch } from '~/schemas/project';
import type { Paginated, ProjectDto } from '~/types/project';
import { api } from './client';

export const projectsApi = {
  list: (q: ListProjectsInput) => api.get<Paginated<ProjectDto>>('/projects', q),
  get: (id: string) => api.get<ProjectDto>(`/projects/${id}`),
  create: (body: ProjectBody) => api.post<ProjectDto>('/projects', body),
  update: (id: string, body: ProjectPatch) => api.patch<ProjectDto>(`/projects/${id}`, body),
  remove: (id: string) => api.delete(`/projects/${id}`),
};
