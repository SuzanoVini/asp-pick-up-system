/** Server-side log. The one place allowed to write to the console. */
export const logger = {
  error(message: string, cause?: unknown) {
    console.error(message, cause);
  },
};
