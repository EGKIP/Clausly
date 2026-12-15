// Vercel rejects function request bodies over 4.5 MB before our route runs, so
// the stated limit stays under that (with room for multipart overhead). Raise it
// only once files go straight to storage instead of through /api/upload.
export const MAX_UPLOAD_MB = 4;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
