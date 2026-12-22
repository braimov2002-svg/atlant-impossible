// The heart of applications, used by several routes: how an application looks in a
// list, how it moves from one status to the next, and what a changed document does to it.
import type { AppRow } from '../shared/types';
import type { Bindings, Ctx, P, User } from './db';

/** Applications ready for a list. `where` speaks of `a` (applications) and `u` (its student). */
export async function appRows(_env: Bindings, _me: User, _where: string, _params: P[] = [], _tail = 'ORDER BY a.updated_at DESC LIMIT 200'): Promise<AppRow[]> {
  return [];
}

/**
 * Our staff rejected a document: applications not yet at the university that use it go
 * back to the student («Tuzatish kerak»). Answers the statements for the caller's batch
 * and the people to `deliver` to afterwards.
 */
export async function docRejected(_c: Ctx, _doc: { id: number; user_id: number; type: string; reason: string }): Promise<{ stmts: D1PreparedStatement[]; tell: number[] }> {
  return { stmts: [], tell: [] };
}

/** A new version took the place of a document: applications still in our hands take the new one. */
export function docReplaced(_db: D1Database, _oldId: number, _newId: number): D1PreparedStatement[] {
  return [];
}

/** Brings the closing days of drafts up to date with the catalog (all, or one university's). */
export async function refreshDrafts(_env: Bindings, _universityId?: number): Promise<void> {}
