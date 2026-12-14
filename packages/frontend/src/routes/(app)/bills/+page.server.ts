import type { PageServerLoad } from './$types';
import { api } from '#lib/server/api.ts';

export const load: PageServerLoad = async ({ locals }) => {
  try {
    const [upcoming, subscriptions] = await Promise.all([
      api('/subscriptions/upcoming?days=90', {
        accessToken: locals.accessToken,
      }),
      api('/subscriptions', {
        accessToken: locals.accessToken,
      }).catch(() => []),
    ]);

    return { upcoming, subscriptions };
  } catch {
    return { upcoming: [], subscriptions: [] };
  }
};
