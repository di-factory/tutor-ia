import { Buffer } from 'node:buffer';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const signatures = {
  'image/jpeg': (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/png': (bytes) =>
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  'image/webp': (bytes) =>
    bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
};

export class ImageAttachmentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function readImageAttachment(body = {}) {
  if (!body || typeof body !== 'object') body = {};
  if (Object.hasOwn(body, 'images') || Array.isArray(body.image)) {
    throw new ImageAttachmentError('Attach one JPEG, PNG, or WebP image at a time.');
  }
  if (body.image === undefined || body.image === null || body.image === '') return null;
  if (typeof body.image !== 'string') {
    throw new ImageAttachmentError(
      'The attached image is invalid. Choose a JPEG, PNG, or WebP photo.',
    );
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]*={0,2})$/.exec(body.image);
  if (!match) {
    throw new ImageAttachmentError('Choose a valid JPEG, PNG, or WebP photo.');
  }
  const [, mimeType, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new ImageAttachmentError('Images must be 5 MB or smaller.', 413);
  }
  if (!bytes.length || bytes.toString('base64') !== encoded || !signatures[mimeType](bytes)) {
    throw new ImageAttachmentError('The attached file does not match its image format.');
  }
  return { mimeType, base64: encoded };
}
