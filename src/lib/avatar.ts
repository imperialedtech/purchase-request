/** URL of a user's profile photo, versioned so a new upload is never served from cache. */
export const avatarUrl = (userId: string, avatarKey: string | null | undefined) => (avatarKey ? `/api/users/${userId}/avatar?v=${avatarKey.slice(-8)}` : null);
