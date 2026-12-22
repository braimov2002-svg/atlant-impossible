import { Hono } from 'hono';
import type { Env } from '../db';

const app = new Hono<Env>();

export default app;

/** The staff side, mounted at /staff/requests. */
export const staffRequests = new Hono<Env>();
