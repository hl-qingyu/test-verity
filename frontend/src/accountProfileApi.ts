import type { User } from './Auth';
import { createGuards } from './api/guards';
import { apiRequest, encryptedRequest } from './api/http';
import { platformRoleLabels } from './accountRoles';

const userFields = createGuards('invalid_account_response');

export async function updateProfile(
  userId: number,
  fields: {
    login_name: string;
    display_name: string;
    updated_at: string;
    avatar_base64?: string | null;
  },
): Promise<User> {
  const data = userFields.obj(
    await apiRequest('/api/auth/me', { method: 'PATCH', body: JSON.stringify(fields) }),
  );
  if (data.id !== userId) userFields.invalid();
  return {
    id: userId,
    login_name: userFields.str(data.login_name),
    display_name: userFields.str(data.display_name),
    platform_role: userFields.choice(data.platform_role, platformRoleLabels),
    updated_at: userFields.str(data.updated_at),
    has_avatar: userFields.bool(data.has_avatar),
  };
}

export async function changePassword(fields: {
  current_password: string;
  password: string;
  confirm_password: string;
}): Promise<void> {
  const data = userFields.obj(await encryptedRequest('/api/auth/me/password', fields, 15000));
  if (data.changed !== true) userFields.invalid();
}
