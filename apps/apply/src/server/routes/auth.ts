import { Hono } from 'hono';
import type { Env } from '../db';

const app = new Hono<Env>();

export default app;
