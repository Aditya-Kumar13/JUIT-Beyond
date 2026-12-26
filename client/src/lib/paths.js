// The public address of a story, achievement or event.
const sections = { story: 'stories', achievement: 'achievements', event: 'events' };
export const postPath = (post) => `/${sections[post.kind] ?? 'stories'}/${post.slug}`;
