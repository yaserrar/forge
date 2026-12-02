import type { HealthDto } from '~/types/health';
import { api } from './client';

export const healthApi = {
  get: (signal?: AbortSignal) => api.get<HealthDto>('/health', undefined, signal),
};
