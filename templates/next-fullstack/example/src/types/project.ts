// What the API returns (shared with the client)
export type ProjectDto = { id: string; name: string; description: string | null; createdAt: string; updatedAt: string };
export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };
