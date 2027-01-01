/**
 * Idempotent setup for the Montagekalender: builds the indexes that enforce
 * scheduling correctness and seeds the default Regelwerk settings document.
 * Also the indexes of the assistant's conversations: one running per person
 * and Anfrage, the earlier ones, and when each is deleted. And those of the app: sign-in codes that
 * are gone after two minutes, and the phones that get notifications.
 *
 * Run with the app's env loaded:
 *   pnpm db:ensure-indexes
 * (wired in the root package.json to `node --env-file=apps/frontend/.env.local`).
 */
import {
  connectedDatabaseName,
  dbConnect,
} from "@com.synergy/frontend-backend-dashboard/mongodb";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import AppDevice from "@com.synergy/frontend-backend-dashboard/models/appDevice";
import AppLoginCode from "@com.synergy/frontend-backend-dashboard/models/appLoginCode";
import AssistantChat from "@com.synergy/frontend-backend-dashboard/models/assistantChat";
import AssistantPastChat from "@com.synergy/frontend-backend-dashboard/models/assistantPastChat";
import AssistantUpload from "@com.synergy/frontend-backend-dashboard/models/assistantUpload";
import AutomationRun from "@com.synergy/frontend-backend-dashboard/models/automationRun";
import Contact from "@com.synergy/frontend-backend-dashboard/models/contact";
import CustomValues from "@com.synergy/frontend-backend-dashboard/models/customValues";
import Equipment from "@com.synergy/frontend-backend-dashboard/models/equipment";
import EquipmentDay from "@com.synergy/frontend-backend-dashboard/models/equipmentDay";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import PvConfigurator from "@com.synergy/frontend-backend-dashboard/models/pvConfigurator";
import Questionnaire from "@com.synergy/frontend-backend-dashboard/models/questionnaire";
import QuestionnaireDay from "@com.synergy/frontend-backend-dashboard/models/questionnaireDay";
import QuestionnaireVersion from "@com.synergy/frontend-backend-dashboard/models/questionnaireVersion";
import Acceptance from "@com.synergy/frontend-backend-dashboard/models/acceptance";
import SearchEntry from "@com.synergy/frontend-backend-dashboard/models/searchEntry";
import SignedDocument from "@com.synergy/frontend-backend-dashboard/models/signedDocument";
import FileRemoval from "@com.synergy/frontend-backend-dashboard/models/fileRemoval";
import Notice from "@com.synergy/frontend-backend-dashboard/models/notice";
import Payment from "@com.synergy/frontend-backend-dashboard/models/payment";
import InvoiceLetter from "@com.synergy/frontend-backend-dashboard/models/invoiceLetter";
import LegalConsent from "@com.synergy/frontend-backend-dashboard/models/legalConsent";
import LegalText from "@com.synergy/frontend-backend-dashboard/models/legalText";
import Task from "@com.synergy/frontend-backend-dashboard/models/task";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import CheckNote from "@com.synergy/frontend-backend-dashboard/models/checkNote";
import CompanyMember from "@com.synergy/frontend-backend-dashboard/models/companyMember";
import Failure from "@com.synergy/frontend-backend-dashboard/models/failure";
import FileAccess from "@com.synergy/frontend-backend-dashboard/models/fileAccess";
import GuestAssignment from "@com.synergy/frontend-backend-dashboard/models/guestAssignment";
import IncomingInvoice from "@com.synergy/frontend-backend-dashboard/models/incomingInvoice";
import Invoice from "@com.synergy/frontend-backend-dashboard/models/invoice";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import Offer from "@com.synergy/frontend-backend-dashboard/models/offer";
import OperationNote from "@com.synergy/frontend-backend-dashboard/models/operationNote";
import PersonalSetup from "@com.synergy/frontend-backend-dashboard/models/personalSetup";
import ImportEntry from "@com.synergy/frontend-backend-dashboard/models/importEntry";
import ImportMemory from "@com.synergy/frontend-backend-dashboard/models/importMemory";
import ImportPiece from "@com.synergy/frontend-backend-dashboard/models/importPiece";
import ImportRun from "@com.synergy/frontend-backend-dashboard/models/importRun";
import ProcessHook from "@com.synergy/frontend-backend-dashboard/models/processHook";
import ProcessRun from "@com.synergy/frontend-backend-dashboard/models/processRun";
import ProcessStep from "@com.synergy/frontend-backend-dashboard/models/processStep";
import ProjectRequest from "@com.synergy/frontend-backend-dashboard/models/projectRequest";
import Qualification from "@com.synergy/frontend-backend-dashboard/models/qualification";
import ServicePicture from "@com.synergy/frontend-backend-dashboard/models/servicePicture";
import SettingsVersion from "@com.synergy/frontend-backend-dashboard/models/settingsVersion";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import SupportAccess from "@com.synergy/frontend-backend-dashboard/models/supportAccess";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import WorkDocument from "@com.synergy/frontend-backend-dashboard/models/workDocument";
import WorkTime from "@com.synergy/frontend-backend-dashboard/models/workTime";
import DataExport from "@com.synergy/frontend-backend-dashboard/models/dataExport";
import HelpRequest from "@com.synergy/frontend-backend-dashboard/models/helpRequest";
import NewsItem from "@com.synergy/frontend-backend-dashboard/models/newsItem";
import StepReminder from "@com.synergy/frontend-backend-dashboard/models/stepReminder";
import MontageSettings from "@com.synergy/frontend-backend-dashboard/settings";
import { seedMontageSettings } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";

async function main() {
  const mongoose = await dbConnect();
  console.log(`Database: ${connectedDatabaseName()}`);
  console.log("Connected. Syncing indexes…");

  // syncIndexes creates missing indexes and drops obsolete ones — idempotent.
  for (const model of [
    Team,
    TeamDayOccupancy,
    Booking,
    Equipment,
    EquipmentDay,
    MontageSettings,
    // One conversation per person, Anfrage and company; also the switch to
    // that: before there was only one company.
    AssistantChat,
    AssistantPastChat,
    AssistantUpload,
    AppLoginCode,
    AppDevice,
    // Unique per company now; the old index without it goes.
    MontageTeamApplication,
    StepReminder,
    // Each rule once per occasion, one set of own fields per place.
    AutomationRun,
    CustomValues,
    // One address per questionnaire, one count per day.
    Questionnaire,
    QuestionnaireVersion,
    QuestionnaireDay,
    PvConfigurator,
    // One contact per e-mail address, and the words of the search.
    Contact,
    Acceptance,
    SearchEntry,
    SignedDocument,
    Task,
    FileRemoval,
    Notice,
    Payment,
    InvoiceLetter,
    // One yes per company and version of the terms.
    LegalText,
    LegalConsent,
    // One package with all data at a time.
    DataExport,
    // Questions of the companies to the operator, and „Was ist neu“.
    HelpRequest,
    NewsItem,
    // „So sieht ein gutes Foto aus“, for the „Leistungen“.
    ServicePicture,
    // What customers and teams are asked for.
    ProjectRequest,
    // „Abläufe“: what runs, its steps, and the addresses for other programs.
    ProcessRun,
    ProcessStep,
    ProcessHook,
    // „Importieren“: lists on their way in, and the way back.
    ImportRun,
    ImportPiece,
    ImportEntry,
    ImportMemory,
  ]) {
    const result = await model.syncIndexes();
    console.log(`  ${model.modelName}: ${JSON.stringify(result)}`);
  }

  // Only adds what is missing: these are older, and somebody may have made an
  // index of their own there.
  for (const model of [
    Submit,
    Step,
    Chat,
    Message,
    MessageRead,
    Vault,
    Asset,
    AuditLog,
    FileAccess,
    Offer,
    Invoice,
    IncomingInvoice,
    WorkTime,
    WorkDocument,
    CheckNote,
    GuestAssignment,
    Qualification,
    CompanyMember,
    PersonalSetup,
    SettingsVersion,
    SupportAccess,
    Failure,
    OperationNote,
  ]) {
    await model.createIndexes();
    console.log(`  ${model.modelName}: has its indexes`);
  }

  console.log("Seeding default Regelwerk settings…");
  await runAsCompany(OPERATOR_ID, seedMontageSettings);

  console.log("Done.");
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
