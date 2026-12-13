import { redirect } from 'next/navigation';
import { ApiError, type Me } from '@clinic/api-client';
import { renderApi } from '../server-api';

/**
 * Data Access Layer entry point for pages: the signed-in doctor, or a redirect to /login.
 * Reads the request (cookies), so call it inside a <Suspense> boundary.
 */
export async function getCurrentDoctor(): Promise<Me> {
  let me: Me;
  try {
    me = await renderApi().auth.me();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) redirect('/login');
    throw e;
  }
  if (me.role !== 'doctor') redirect('/login');
  return me;
}
