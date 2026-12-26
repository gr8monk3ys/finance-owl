import type { PageServerLoad } from './$types';
import { api } from '#lib/server/api.ts';

export const load: PageServerLoad = async ({ locals }) => {
  const { accessToken } = locals;

  const [upcoming, subscriptions] = await Promise.all([
    api('/subscriptions/upcoming?days=90', { accessToken }).catch(() => []),
    api('/subscriptions', { accessToken }).catch(() => []),
  ]);

  return { upcoming, subscriptions };
};
