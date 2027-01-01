/**
 * The English of what only the server says: errors, mails, notices. What a
 * page shows as well stands in pages/, once.
 */
import type { Catalogue } from "../translate";
import assistant from "./server/assistant.json";
import billing from "./server/billing.json";
import builder from "./server/builder.json";
import calendar from "./server/calendar.json";
import companies from "./server/companies.json";
import conversations from "./server/conversations.json";
import daily from "./server/daily.json";
import enquiries from "./server/enquiries.json";
import imports from "./server/imports.json";
import invoices from "./server/invoices.json";
import material from "./server/material.json";
import offers from "./server/offers.json";
import partners from "./server/partners.json";
import people from "./server/people.json";
import processes from "./server/processes.json";
import questionnaires from "./server/questionnaires.json";
import serviceWork from "./server/serviceWork.json";
import requests from "./server/requests.json";
import services from "./server/services.json";
import settings from "./server/settings.json";
import shared from "./server/shared.json";
import steps from "./server/steps.json";
import tour from "./server/tour.json";

export const serverTexts: Catalogue = {
  ...assistant,
  ...billing,
  ...builder,
  ...calendar,
  ...companies,
  ...conversations,
  ...daily,
  ...enquiries,
  ...imports,
  ...invoices,
  ...material,
  ...offers,
  ...partners,
  ...people,
  ...processes,
  ...questionnaires,
  ...requests,
  ...services,
  ...serviceWork,
  ...settings,
  ...shared,
  ...steps,
  ...tour,
};
