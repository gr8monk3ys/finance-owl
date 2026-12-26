import type { PageServerLoad, Actions } from './$types';
import { api } from '#lib/server/api.ts';
import { getErrorMessage } from '#lib/server/error.ts';

export const load: PageServerLoad = async ({ locals }) => {
  const deletion = await api('/account/delete/status', { accessToken: locals.accessToken }).catch(
    () => null,
  );
  return { deletion };
};

export const actions = {
  requestDeletion: async ({ request, locals }) => {
    const fd = await request.formData();
    const reason = fd.get('reason') as string;
    try {
      await api('/account/delete', {
        method: 'POST',
        body: { reason },
        accessToken: locals.accessToken,
      });
      return { success: true, message: 'Deletion request submitted' };
    } catch (e: unknown) {
      return { error: getErrorMessage(e) };
    }
  },
  cancelDeletion: async ({ locals }) => {
    try {
      await api('/account/delete/cancel', { method: 'POST', accessToken: locals.accessToken });
      return { success: true, message: 'Deletion request cancelled' };
    } catch (e: unknown) {
      return { error: getErrorMessage(e) };
    }
  },
} satisfies Actions;
