export interface AdminSession {
  email: string;
}

export interface AdminWorkspace {
  id: string;
  name: string;
  slug: string;
  owner: string;
  ownerEmail: string | null;
  staffCount: number;
  billingStatus: string | null;
  demo: boolean;
  suspended: boolean;
}

export interface AuditEvent {
  id: number;
  at: number;
  actor: string;
  action: string;
  workspaceId: string | null;
  target: string | null;
}

export interface AdminPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
