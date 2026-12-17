import type { Choices } from "./vocabulary";
import { RequestError, type LearnerRequest } from "@/features/auth/api";

export interface Bookmark {
  id: string;
  materialId: string;
  createdAt: string;
}
export interface PathItem {
  position: number;
  materialId?: string;
  material?: {
    id: string;
    title: string | null;
    description?: string | null;
    iconKey?: string | null;
  };
}
export interface PersonalPath {
  goal?: string | null;
  revision?: number;
  id: string;
  title: string;
  description: string | null;
  items: PathItem[];
}
export interface PathInput {
  operationId?: string;
  collectionRevision?: number;
  revision?: number;
  goal?: string | null;
  title?: string;
  description?: string | null;
  items?: { materialId: string; position: number; source?: string }[];
}
export interface LearnerProfile {
  previousName?: string;
  previousChoices?: { group: string; values: string[] }[];
  displayName: string | null;
  email: string | null;
  revision: number;
  setupComplete: boolean;
  additionalEmail: string | null;
  addressVersion: number;
  additionalVerified: boolean;
  preferencesAvailable: boolean;
  vocabularyVersion: string;
  preferences: Choices;
  inactivityDeadline: string | null;
}
export type ProfilePatch = Partial<
  Pick<
    LearnerProfile,
    "displayName" | "additionalEmail" | "preferences" | "vocabularyVersion"
  >
>;
export const getProfile = (request: LearnerRequest) =>
  request<LearnerProfile>("/me/profile");
export const saveProfile = (
  request: LearnerRequest,
  revision: number,
  patch: ProfilePatch,
) =>
  request<LearnerProfile>("/me/profile", {
    method: "PATCH",
    body: JSON.stringify({ ...patch, revision }),
  });
const activityHeader = { "X-Learning-Hub-Activity": "1" };
export const getBookmarks = (request: LearnerRequest, activity = false) =>
  request<Bookmark[]>("/me/bookmarks", {
    headers: activity ? activityHeader : {},
  });
export type Kind = "material" | "publicPath";
export interface Row {
  id: string;
  title: string | null;
  description: string | null;
  available: boolean;
  saved: boolean;
  iconKey?: string | null;
}
export interface Results {
  items: Row[];
  revision: number;
  page: number;
  range: [number, number];
  total: number;
  counts: Record<Kind | "personal", number>;
  snapshot: string;
}
export function query(
  request: LearnerRequest,
  kind: Kind,
  view: "saved" | "discover",
  page: number,
  filters: {
    terms?: string;
    includeSaved?: boolean;
    revision?: number;
    snapshot?: string;
  } = {},
) {
  return request<Results>("/me/collections/query", {
    method: "POST",
    body: JSON.stringify({ kind, view, page, ...filters }),
  });
}
export function setBookmark(
  request: LearnerRequest,
  kind: Kind,
  id: string,
  saved: boolean,
  revision: number,
) {
  return request<{ revision: number }>(
    `/me/collections/${kind}/${encodeURIComponent(id)}`,
    { method: "PUT", body: JSON.stringify({ saved, revision }) },
  );
}
export const addBookmark = async (request: LearnerRequest, id: string) =>
  setBookmark(
    request,
    "material",
    id,
    true,
    (await query(request, "material", "saved", 1)).revision,
  );
export const removeBookmark = async (request: LearnerRequest, id: string) =>
  setBookmark(
    request,
    "material",
    id,
    false,
    (await query(request, "material", "saved", 1)).revision,
  );
export const getPaths = (request: LearnerRequest) =>
  request<PersonalPath[]>("/me/learning-paths", { headers: activityHeader });
export async function loadPaths(request: LearnerRequest, pathId?: string) {
  if (pathId === undefined) return getPaths(request);
  try {
    const detail = await request<PersonalPath>(
      `/me/learning-paths/${encodeURIComponent(pathId)}`,
      { headers: activityHeader },
    );
    return detail.id === pathId ? [detail] : [];
  } catch (e) {
    if (e instanceof RequestError && (e.status === 404 || e.status === 400))
      return [];
    throw e;
  }
}
export const savePath = (
  request: LearnerRequest,
  input: PathInput,
  id?: string,
) =>
  request(
    id ? `/me/learning-paths/${encodeURIComponent(id)}` : "/me/learning-paths",
    { method: id ? "PATCH" : "POST", body: JSON.stringify(input) },
  );
export const deletePath = (
  request: LearnerRequest,
  id: string,
  revision?: number,
) =>
  request(`/me/learning-paths/${encodeURIComponent(id)}`, {
    method: "DELETE",
    body: JSON.stringify({ revision }),
  });
