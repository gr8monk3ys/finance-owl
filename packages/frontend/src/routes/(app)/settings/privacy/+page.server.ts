import type { Actions } from './$types';
import { api } from '#lib/server/api.ts';
import { getErrorMessage } from '#lib/server/error.ts';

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
} satisfies Actions;
