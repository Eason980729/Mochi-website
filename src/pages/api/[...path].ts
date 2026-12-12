import type { APIRoute } from 'astro';
import { notFound } from '../../lib/dashboard/api';

export const prerender = false;

/** Any /api path without its own route: the same 404 the owner APIs give everyone but the owner. */
export const ALL: APIRoute = () => notFound();
