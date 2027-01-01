import { api, API_TAGS } from "@com.synergy/frontend-backend-dashboard/api";

/**
 * After a card was carried out the page shows the new state. All there is:
 * only what is on the screen is loaded again, and a list of what cards can
 * change would miss something sooner or later.
 */
export const reloadPage = () => api.util.invalidateTags([...API_TAGS]);
