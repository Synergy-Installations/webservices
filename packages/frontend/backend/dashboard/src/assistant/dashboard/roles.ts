/** Which assistant someone gets, by their side of the Anfrage — pure. */
import type { OrderRole } from "../../auth/access";
import type { DashboardAssistantFeature } from "../limits";

export const FEATURE_OF_ROLE: Record<OrderRole, DashboardAssistantFeature> = {
  office: "dashboardAssistant",
  crew: "dashboardAssistantCrew",
  customer: "dashboardAssistantCustomers",
  // Somebody the office has let in: a Subfirma.
  guest: "dashboardAssistantPartners",
};

export const ASSISTANT_FEATURES = Object.values(FEATURE_OF_ROLE);

/** Answer of GET /api/dashboard/assistant/status. */
export interface AssistantStatus {
  isOn: boolean;
  role: OrderRole;
}
