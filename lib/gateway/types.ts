export interface GatewayEnvelope<T> {
  data?: T;
  items?: T;
  total?: number;
  message?: string;
  error?: string;
}

export interface NamedCatalogItem {
  id: string;
  name: string;
}

export interface GatewayEventEdition {
  id: string;
  title: string | null;
  description: string | null;
  startAt: string | null;
  endAt: string | null;
  format: string | null;
  location: string | null;
  eventUrl: string | null;
  registrationUrl: string | null;
  isTimeDisplayed: boolean | null;
}

export interface GatewayEventSeries {
  id: string;
  name: string;
}

export interface GatewayMaterial {
  iconKey?: string | null;
  id: string;
  title: string | null;
  description: string | null;
  eventEditions: GatewayEventEdition[];
  seriesIds?: string[];
  topics: NamedCatalogItem[];
  tools: NamedCatalogItem[];
  systems: NamedCatalogItem[];
  instructors: NamedCatalogItem[];
  resources: CatalogResource[];
}

export interface GatewayMaterialPage {
  items: GatewayMaterial[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface CatalogResource {
  id: string;
  title: string;
  type: string;
  url?: string | null;
  verificationStatus?: string | null;
}

export interface CatalogMaterial {
  iconKey?: string | null;
  id: string;
  title: string;
  description?: string | null;
  summary?: string | null;
  date?: string | null;
  topics: string[];
  tools: string[];
  systems: string[];
  instructors: string[];
  program?: string | null;
  series?: string | null;
  seriesIds?: string[];
  resources: CatalogResource[];
  primaryUrl?: string | null;
}

export interface LearningPathMaterial {
  iconKey?: string | null;
  id: string;
  title: string | null;
  description: string | null;
}

export interface LearningPathItem {
  position: number;
  material: LearningPathMaterial;
}

export interface LearningPath {
  id: string;
  title: string;
  description: string | null;
  audience: string | null;
  prerequisites: string | null;
  estimatedScope: string | null;
  items: LearningPathItem[];
}

export type GatewayListResponse<T> = T[] | GatewayListEnvelope<T>;

export interface GatewayListEnvelope<T> {
  data?: T[];
  items?: T[];
  results?: T[];
}

export interface GatewayLearningPath {
  id: string;
  name?: string;
  title?: string;
  description?: string | null;
  material_ids?: string[];
  materialIds?: string[];
}

export interface GatewayEvent {
  id: string;
  title?: string;
  name?: string;
  start_date?: string | null;
  startDate?: string | null;
  url?: string | null;
}

export interface GatewayProgram {
  id: string;
  name: string;
  eyebrow?: string | null;
  description?: string | null;
}
