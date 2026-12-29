/** A job failure that retrying cannot fix (for example an email template that no longer exists). */
export class PermanentJobError extends Error {}
