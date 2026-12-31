import { api } from "@com.synergy/frontend-backend-dashboard/api";

/**
 * After a card was carried out the page shows the new state. Everything a
 * card can change; only what is on the screen is loaded again.
 */
export const reloadPage = () =>
  api.util.invalidateTags([
    "Submits",
    "Messages",
    "Steps",
    "Chats",
    "Vaults",
    "Assets",
    "Bookings",
    "Calendar",
    "Offers",
    "MaterialLists",
    "Tasks",
    "ExtraServices",
    "WorkDocuments",
    "HandoverFolder",
    "Equipment",
    "UnreadMessages",
    "ProjectClosing",
  ]);
