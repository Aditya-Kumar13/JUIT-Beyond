// Matches MAX_IMAGE_BYTES and sniffImage on the server, which check the file again.
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const checkImage = (file, what = 'The image') => (!IMAGE_TYPES.includes(file.type) ? 'Use a JPG, PNG or WebP image.' : file.size > MAX_IMAGE_BYTES ? `${what} must be 4 MB or smaller.` : '');
