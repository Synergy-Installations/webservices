/**
 * What stays German in the English dashboard, and why. Each line is
 *
 *   a folder              „db/“
 *   a file                „adviser/mail.ts“
 *   a part of a file      „forms/formMails.ts#CUSTOMER“
 *   a name in this part   „builder/rules.ts#RULE_EXAMPLES.body“
 *   a single text         „platform/spreadsheet.ts: Target“
 *
 * Read by language.test.ts.
 */
import {
  sampleValues,
  standardWords,
  TEXT_KEYS,
} from "@com.synergy/frontend-backend-dashboard/builder/texts";

const PDF = "PDFs stay German, and what stands on them";
const FILES = "tables for Excel stay German, like the PDFs";
const CLAUDE = "instructions to Claude, nobody sees them";
const CONTENT = "content a company starts with and changes: like typed by them";
const WEBSITE = "the website and its forms have texts of their own";
const COPIES = "the name of a copy, which people can change";
const CODE = "names in the code or errors for the log, not for people";

/** Names stay names. */
export const OWN_NAMES = ["Synergie", "Synergie Montagen", "SYNERGIE Montagen"];

/**
 * Short answers of the server to another program. Where people see one of
 * them, a page says its own sentence instead (offers/problem.ts).
 */
export const TECHNICAL = [
  "Unauthorized",
  "Unauthorized or not enough rights",
  "Forbidden",
  "Not found",
  "Bad request",
  "Invalid request",
  "Invalid body",
  "Server error",
  "Not set up",
  "Upload not configured",
  "Wrong signature",
  "File is missing",
  "Text or file is missing",
  "The login service refused: {}",
  "Bearer {}",
  "max",
];

/**
 * What „Texte“ in the settings starts with: goes to customers and is changed
 * by the company, and the invented project the preview shows.
 */
export const STANDARD_TEXTS = TEXT_KEYS.flatMap((key) => [
  ...Object.values(standardWords(key)),
  ...Object.values(sampleValues(key)),
]);

/**
 * The assistant in the dashboard: nearly every text there is for Claude and
 * stays German. For people is only what goes through `say` and the `status`
 * of a tool. That no card forgets it: assistantCards.test.ts, assistantAreas.test.ts.
 */
export const FOR_CLAUDE =
  /^assistant\/(?!chatStore|keeping|talkText|proposals|dashboard\/startQuestions|files\/)/;

/** Below packages/frontend/ui/src/dashboard. */
export const GERMAN_PAGES: Record<string, string> = {
  "../assistant/look.tsx": "shared with the website, with its own English",
  "assistant/reload.ts": CODE,
  "../shared/montage/MontageSlotCalendar.tsx": "has both languages itself",
  "billing/PricingPage.tsx": WEBSITE,
  "billing/SubscriptionSection.tsx: bezahlt": CODE,
  "daily/help/topics.ts#HELP_TOPICS.key": CODE,
  "builder/TextsEditor.tsx#placeOnPaper": CODE,
  "imports/texts.ts#FILE_NAMES": FILES,
  "settings/sections/importieren.ts: importieren": CODE,
  "offers/calculationDraft.ts#questionsAsMessage":
    "the beginning of a message to a customer",
  "forms/FormsPage.tsx: {} (Kopie)": COPIES,
  "forms/pv/PvConfiguratorsPage.tsx: {} (Kopie)": COPIES,
  "forms/AfterPart.tsx: Ihre Anfrage bei {company}":
    "an example in the language of the questionnaire",
};

/** Below apps/frontend/src/app/[locale]/api/dashboard. */
export const GERMAN_ROUTES: Record<string, string> = {
  "users/webhooks/route.ts": CODE,
  "imports/[importId]/problems/route.ts": FILES,
  "submits/[id]/handover/zip/route.ts#handleGet.name": FILES,
};

/** Below packages/frontend/backend/dashboard/src. */
export const GERMAN_BACKEND: Record<string, string> = {
  "db/": CODE,
  "trigger/": CODE,
  "operations/loadTest.ts": CODE,
  "store/slices/api/": CODE,
  "shared/": CODE,
  "storage/zip.ts": CODE,
  "storage/edge/": CODE,
  "companies/outside.ts": CODE,
  "language/": "the words themselves",
  "websiteAssistant/": WEBSITE,
  "adviser/adviserStore.ts": WEBSITE,
  "adviser/assumed.ts": WEBSITE,
  "adviser/heatPump.ts": WEBSITE,
  "adviser/heatPumpValues.ts": WEBSITE,
  "adviser/mail.ts": WEBSITE,
  "adviser/prices.ts": WEBSITE,
  "adviser/questions.ts": WEBSITE,
  "adviser/renovation.ts": WEBSITE,
  "adviser/renovationValues.ts": WEBSITE,
  "adviser/result.ts": WEBSITE,
  "adviser/steps.ts": WEBSITE,
  "adviser/storage.ts": WEBSITE,
  "adviser/storageValues.ts": WEBSITE,
  "adviser/storedEstimate.ts": WEBSITE,
  "adviser/submitDeletion.ts": WEBSITE,
  "adviser/submitForm.ts": WEBSITE,
  "adviser/summary.ts": WEBSITE,
  "adviser/tariff.ts": WEBSITE,
  "adviser/tariffValues.ts": WEBSITE,
  "adviser/topics.ts": WEBSITE,
  "adviser/values.ts": WEBSITE,
  "funnel-extraction/": WEBSITE,
  "pvConfigurator/mail.ts": WEBSITE,
  "pvConfigurator/summary.ts": WEBSITE,
  "pvConfigurator/samplePriceList.ts": FILES,
  "billing/gateway.ts#BadSignature": CODE,
  "billing/vat.ts#EU_COUNTRIES": CODE,
  "billing/vat.ts#COUNTRIES": CODE,
  "closing/bankStatement.ts#NO_NAMES": CODE,
  "forms/coreFields.ts#HANDOVER_UIDS": CODE,
  "forms/look.ts#FORM_FONTS.family": CODE,
  "forms/embed.ts: einbetten": CODE,
  "forms/formView.ts: einbetten": CODE,
  "forms/starters.ts: arbeiten": CODE,
  "forms/starters.ts: haken": CODE,
  "platform/companyRules.ts#BLOCKED_SLUGS": CODE,
  "orders/stepReminderRun.ts: Reminder not sent": CODE,
  "platform/features/daily.ts#DAILY_FEATURES.value": CODE,
  "platform/features/daily.ts#DAILY_FEATURES.standard": CODE,
  "platform/spreadsheet.ts: Relationship": CODE,
  "platform/spreadsheet.ts: Id": CODE,
  "platform/spreadsheet.ts: Target": CODE,
  "pvConfigurator/answers.ts#roofCard": CODE,
  "billing/planHint.ts#ENGLISH_PLAN_HINTS": "the English itself",
  "forms/outline.ts": CLAUDE,
  "forms/edit.ts#TITLES": CONTENT,
  "forms/edit.ts: {} (Kopie)": COPIES,
  "billing/stripeGateway.ts: USt.": "on the invoice of Stripe",
  "forms/texts.ts#DE": "questionnaires have their own two languages",
  "forms/texts.ts#EN": "questionnaires have their own two languages",
  "forms/formMails.ts#CUSTOMER": "questionnaires have their own two languages",
  "forms/starters.ts#contactPage": CONTENT,
  "forms/starters.ts#address": CONTENT,
  "forms/starters.ts#ROOFS": CONTENT,
  "forms/starters.ts#STARTERS.title": CONTENT,
  "forms/starters.ts#STARTERS.intro": CONTENT,
  "forms/starters.ts#STARTERS.pages": CONTENT,
  "forms/starters.ts#STARTERS.help": CONTENT,
  "forms/starters.ts#STARTERS.options": CONTENT,
  "forms/starters.ts#STARTERS.means": CONTENT,
  "forms/starters.ts#STARTERS.placeholder": CONTENT,
  "services/combineForms.ts#WORDS": CONTENT,
  "services/positions.ts#SMALL_PARTS": CONTENT,
  "services/positions.ts#START_UP": CONTENT,
  "services/positions.ts#GRID": CONTENT,
  "services/positions.ts#SHIPPED": CONTENT,
  "services/shipped.ts#INSPECTION": CONTENT,
  "services/shipped.ts#METER_CUPBOARD": CONTENT,
  "services/shipped.ts#NETWORK_ANSWER": CONTENT,
  "services/shipped.ts#SHIPPED.hint": CONTENT,
  "services/shipped.ts#SHIPPED.label": CONTENT,
  "services/shipped.ts#SHIPPED.phaseTexts": CONTENT,
  "services/shipped.ts#SHIPPED.requirements": CONTENT,
  "services/shipped.ts#SHIPPED.step": CONTENT,
  "services/shipped.ts#SHIPPED.unit": CONTENT,
  "services/shipped.ts#SHIPPED.words": CONTENT,
  "services/shippedTemplates.ts": CONTENT,
  "services/starters.ts": CONTENT,
  "templates/classicTemplate.ts": CONTENT,
  "templates/stepTemplates.ts": CONTENT,
  "templates/stepTexts.ts": CONTENT,
  "templates/scope.ts": CONTENT,
  "portal/sampleContent.ts": CONTENT,
  "scheduling/duration.ts#ROOF_TYPES.type": CODE,
  "auth/currentStep.ts": CONTENT,
  "builder/rules.ts#RULE_EXAMPLES.text": CONTENT,
  "builder/rules.ts#RULE_EXAMPLES.title": CONTENT,
  "builder/rules.ts#RULE_EXAMPLES.subject": CONTENT,
  "builder/rules.ts#RULE_EXAMPLES.body": CONTENT,
  "builder/textSamples.ts": "invented data for the preview of a German mail",
  "offers/createContent.ts": CONTENT,
  "offers/calculation.ts#calculate.description": PDF,
  "offers/serviceCalculation.ts: für {} {}": PDF,
  "offers/offerPdf.ts#COLUMNS": PDF,
  "offers/offerPdf.ts#offerDocument": PDF,
  "offers/offerFiles.ts": PDF,
  "closing/invoicePdf.ts": PDF,
  "closing/invoiceDraft.ts": PDF,
  "closing/letterMail.ts": PDF,
  "closing/invoiceExport.ts#HEAD": FILES,
  "closing/invoiceExport.ts#LINE_HEAD": FILES,
  "closing/evaluationCsv.ts": FILES,
  "billing/revenue.ts": FILES,
  "companies/dataAreas.ts": FILES,
  "companies/dataExport.ts#explanation": FILES,
  "companies/dataPeople.ts": FILES,
  "companies/dataPieces.ts": FILES,
  "daily/contactPrivacy.ts#privacyReport": PDF,
  "daily/contactPrivacy.ts#privacyPdf": PDF,
  "documents/contactFree.ts": CODE,
  "documents/extraServiceContent.ts": PDF,
  "documents/acceptance.ts#acceptanceContent": PDF,
  "documents/paperPage.ts": PDF,
  "documents/paperPdf.ts": PDF,
  "documents/signedPage.ts": PDF,
  "documents/signedMail.ts": PDF,
  "documents/prefill.ts": PDF,
  "dataImport/applyRows.ts: Übernommene Rechnung": PDF,
  "dataImport/applyRows.ts: Die Steuer steht auf der ursprünglichen Rechnung.":
    PDF,
  "dataImport/applyRows.ts: Rechnungsbetrag laut {}": PDF,
  "dataImport/askMapping.ts#SYSTEM": CLAUDE,
  "dataImport/askMapping.ts#mappingQuestion": CLAUDE,
  "dataImport/files.ts: {} · Tabelle {}": "the name of a list, like its file",
  "dataImport/importRuns.ts#problemsFile": FILES,
  "dataImport/listText.ts": CLAUDE,
  "dataImport/readFile.ts#SYSTEM": CLAUDE,
  "dataImport/readFile.ts#readNext": CLAUDE,
  "dataImport/targets.ts#CONTACT_EXAMPLES": FILES,
  "dataImport/targets.ts#OWN_FIELDS.example": FILES,
  "dataImport/templates.ts: Vorlage {}.xlsx": FILES,
  "documents/projectFactStore.ts": CLAUDE,
  "documents/draftPaper.ts": CLAUDE,
  "pdf/layout.ts": PDF,
  "pdf/htmlToPdf.ts#htmlToPdf": CODE,
  "ai/material.ts": CLAUDE,
  "assistant/run.ts": CLAUDE,
  "ai/company.ts": CLAUDE,
  "offers/aiDraft.ts": CLAUDE,
  "offers/aiMaterial.ts": CLAUDE,
  "offers/aiServices.ts": CLAUDE,
  "submits/readMessageDraft.ts": CLAUDE,
  "requests/photoCheck.ts#SYSTEM": CLAUDE,
  "processes/assistantTools.ts": CLAUDE,
  "processes/brief.ts": CLAUDE,
  "processes/assistantBlock.ts#systemPrompt": CLAUDE,
  "processes/assistantBlock.ts#firstMessage": CLAUDE,
  "processes/assistantBlock.ts#STOPPED": CLAUDE,
  "processes/assistantBlock.ts#doNow": CLAUDE,
  "processes/assistantBlock.ts#layBefore": CLAUDE,
  "processes/assistantBlock.ts#openFile": CLAUDE,
  "processes/assistantBlock.ts: Das geht in einem Ablauf nicht.": CLAUDE,
  "processes/assistantBlock.ts: Das ist genug für einmal. Ruf jetzt fertig auf.":
    CLAUDE,
  "processes/assistantBlock.ts: Das hast du schon.": CLAUDE,
  "processes/assistantBlock.ts: Erledigt.": CLAUDE,
  "processes/assistantBlock.ts: Liegt dem Büro zur Entscheidung vor.": CLAUDE,
  "processes/shipped.ts": CONTENT,
  "processes/receiveHook.ts": "answers to another program, not to people",
  "processes/webhookOut.ts: Ablauf/1": CODE,
  "processes/runStore.ts": CODE,
  "platform/publicAddress.ts": CODE,
  "requests/photoCheck.ts#checkPhoto": CLAUDE,
  "requests/suggestions.ts#FILLING": CODE,
  "requests/requestFolder.ts": "names of folders are stored with the project",
  "calendar/bookingIcs.ts": "calendar files stay German, like the PDFs",
  "portal/personalCalendar.ts": "calendar files stay German, like the PDFs",
  "scheduling/externalCalendar.ts": "calendar files stay German, like the PDFs",
  "material/materialRequest.ts#standardText": "what goes to dealers is German",
  "material/materialRequest.ts#ownRequestText":
    "what goes to dealers is German",
  "material/materialRequest.ts#factsOf": "what goes to dealers is German",
  "material/materialRequest.ts#buildRequestMail":
    "what goes to dealers is German",
};

/** The reason if this text is on the list. */
export function whyGerman(
  list: Record<string, string>,
  { file, within, text }: { file: string; within: string; text: string }
): string | undefined {
  const [declaration] = within.split(".");
  const key = Object.keys(list).find(
    (entry) =>
      (entry.endsWith("/") && file.startsWith(entry)) ||
      entry === file ||
      entry === `${file}#${declaration}` ||
      entry === `${file}#${within}` ||
      entry === `${file}: ${text}`
  );
  return key && list[key];
}
