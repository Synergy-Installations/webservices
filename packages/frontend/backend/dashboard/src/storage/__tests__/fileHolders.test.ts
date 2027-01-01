import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Model } from "mongoose";
import { describe, expect, it } from "vitest";
import { HOLDERS } from "../fileRemoval";

/**
 * Fields whose name or type allows the path of a file, and why none of a
 * project is in there. A new field that is neither here nor in HOLDERS makes
 * the test fail: its files would be deleted while they are still used.
 */
const WITHOUT_FILES: Record<string, readonly string[]> = {
  "Only notes which file it was; the file may go.": [
    "FileAccess.filePath",
    "FileAccess.fileName",
  ],
  "The list of what has to go.": ["FileRemoval.filePath"],
  "Which files a conversation can no longer show; it opens none.": [
    "AssistantChat.goneFiles",
    "AssistantPastChat.goneFiles",
  ],
  "Waits to be sorted. Asked to go is only what was sorted and deleted there, or discarded.":
    ["AssistantUpload.filePath"],
  "Asked on its own (isInOwnField): the fields have no fixed names.": [
    "CustomValues.values",
  ],
  "Asked on its own (filesInAnswers): the answers have no fixed names.": [
    "Submit.data",
    "Submit.data.$*",
  ],
  "The file itself is in the database; „logo“ is its name.": [
    "Company.look.logo",
    "Company.logoFile.bytes",
    "LegalText.pdf.bytes",
    "Qualification.file.bytes",
    "ServicePicture.file.bytes",
    "ProjectRequest.picture",
  ],
  "An address on the web or a page, no file of the storage.": [
    "Booking.documentsUrl",
    "CompanySettings.logo",
    "Company.signIn.acsUrl",
    "Company.signIn.metadataUrl",
    "Notice.path",
    "Subscription.openInvoice.url",
    "Subscription.terms.url",
    "SubscriptionPayment.url",
    "Team.externalCalendarUrl",
  ],
  "Packages of „Daten mitnehmen“, removed after a few days (dataExportStore.ts).":
    ["DataExport.parts.filePath", "DataExport.position.after"],
  "People and their rights.": [
    "Chat.members",
    "Step.members",
    "Submit.members",
    "Vault.members",
  ],
  "Settings, numbers and texts without files.": [
    "CalculationValues.labour",
    "CalculationValues.surcharges",
    "CalculationValues.running",
    "CalculationValues.margins",
    "CalculationValues.check",
    "CalculationValues.partner",
    "CalculationValues.provenance",
    "CalculationValues.services",
    "CompanyAvailability.exceptions",
    "CompanySetup.value",
    "FeatureSettings.features",
    "ImportMemory.headings",
    "ImportMemory.words",
    "ImportRun.counts",
    "ImportRun.problems",
    "ImportRun.progress",
    "ImportRun.readings",
    "ImportRun.rows",
    "PersonalSetup.home",
    "PersonalSetup.notices",
    "PersonalSetup.tour",
    "PriceMapping.mapping",
    "PriceMapping.defaults",
    "PvConfigurator.options",
    "Questionnaire.draft",
    "QuestionnaireDay.shown",
    "QuestionnaireDay.done",
    "QuestionnaireVersion.definition",
    "SettingsVersion.value",
    "SettingsVersion.changes.before",
    "SettingsVersion.changes.after",
    "StepTemplate.steps.when",
    "StepTemplate.steps.tasks.when",
    "SupportAccess.visits",
  ],
  "What somebody typed or was billed: words and amounts, no files.": [
    "AuditLog.changes.before",
    "AuditLog.changes.after",
    "Contact.merges.added",
    "ImportEntry.before",
    "ImportEntry.after",
    "ImportPiece.rows",
    "ImportPiece.plan",
    "ImportRun.tables",
    "IncomingInvoice.content",
    "IncomingInvoice.issuer",
    "Invoice.content.tax",
    "Invoice.issuer",
    "MaterialRequest.answer.prices",
    "Offer.content.tax",
    "Offer.content.calculation",
    "Offer.priceCheck",
    "Step.description",
    "WorkDocument.values",
  ],
  // Own fields for a file are filled in by nobody there (isFillable).
  "„Abläufe“: they know files by the id of their Asset only.": [
    "ProcessRun.blocks",
    "ProcessRun.wait",
    "ProcessRun.facts",
    "ProcessRun.cards.act",
    "ProcessStep.deeds.undo",
  ],
  "Only for trying out subscriptions.": ["SimulatedAccount.data"],
};

const SOUNDS_LIKE_A_FILE = /file|path|url|src|photo|picture|image|logo|pdf/i;

/** Every field of the model that could hold the path of a file. */
function candidates(schema: any, name: string, prefix = ""): string[] {
  const found: string[] = [];
  schema.eachPath((path: string, type: any) => {
    const at = `${prefix}${path}`;
    if (type.schema) {
      found.push(...candidates(type.schema, name, `${at}.`));
      return;
    }
    const inner = type.caster?.instance ?? type.$embeddedSchemaType?.instance;
    const isOpen = [type.instance, inner].some((kind) =>
      ["Mixed", "Map", "Buffer"].includes(kind)
    );
    const isText = [type.instance, inner].includes("String");
    const last = path.split(".").pop() ?? "";
    if (isOpen || (isText && SOUNDS_LIKE_A_FILE.test(last))) {
      found.push(`${name}.${at}`);
    }
  });
  return found;
}

describe("HOLDERS", () => {
  it("knows every field that holds a file of an Anfrage", async () => {
    const folder = join(__dirname, "../../db/models");
    const fields: string[] = [];
    for (const file of readdirSync(folder)) {
      if (!file.endsWith(".ts")) continue;
      const { default: model } = (await import(join(folder, file))) as {
        default?: Model<any>;
      };
      if (model?.schema)
        fields.push(...candidates(model.schema, model.modelName));
    }
    expect(fields).toContain("Message.assets");

    // „assets.filePath“ covers the untyped list „assets“ as well.
    const held = HOLDERS.flatMap(([model, ...paths]) =>
      paths.flatMap((path) => [
        `${model.modelName}.${path}`,
        `${model.modelName}.${path.split(".").slice(0, -1).join(".")}`,
      ])
    );
    const explained = Object.values(WITHOUT_FILES).flat();
    // Missing one? Add it to HOLDERS, or above with the reason.
    expect(
      fields.filter((field) => ![...held, ...explained].includes(field))
    ).toEqual([]);
    // What is gone from the models has to go here as well.
    expect(explained.filter((field) => !fields.includes(field))).toEqual([]);
    expect(explained.filter((field) => held.includes(field))).toEqual([]);
  });
});
