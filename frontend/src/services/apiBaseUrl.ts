/** API base URL used when VITE_API_BASE_URL is not set (local development). Shared by the API
 *  client and the production Content Security Policy so the two can never disagree. */
export const DEFAULT_API_BASE_URL = 'http://localhost:3000/api';
