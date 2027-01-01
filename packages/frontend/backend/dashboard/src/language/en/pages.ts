/** The English of everything a page shows. Goes to the browser. */
import type { Catalogue } from "../translate";
import assistant from "./pages/assistant.json";
import billing from "./pages/billing.json";
import builder from "./pages/builder.json";
import calendar from "./pages/calendar.json";
import companies from "./pages/companies.json";
import conversations from "./pages/conversations.json";
import daily from "./pages/daily.json";
import documents from "./pages/documents.json";
import enquiries from "./pages/enquiries.json";
import funding from "./pages/funding.json";
import imports from "./pages/imports.json";
import invoices from "./pages/invoices.json";
import material from "./pages/material.json";
import offers from "./pages/offers.json";
import partners from "./pages/partners.json";
import people from "./pages/people.json";
import processes from "./pages/processes.json";
import questionnaires from "./pages/questionnaires.json";
import serviceWork from "./pages/serviceWork.json";
import requests from "./pages/requests.json";
import services from "./pages/services.json";
import settings from "./pages/settings.json";
import shared from "./pages/shared.json";
import steps from "./pages/steps.json";
import tour from "./pages/tour.json";

export const pageTexts: Catalogue = {
  ...assistant,
  ...billing,
  ...builder,
  ...calendar,
  ...companies,
  ...conversations,
  ...daily,
  ...documents,
  ...enquiries,
  ...funding,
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
