import type { HealthDto } from '~/types/health';
import { api } from './client';

export const healthApi = {
  get: () => api.get<HealthDto>('/health'),
};
