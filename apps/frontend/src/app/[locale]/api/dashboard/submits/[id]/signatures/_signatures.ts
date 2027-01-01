import { NextRequest } from "next/server";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { companyWords } from "@com.synergy/frontend-backend-dashboard/builder/ownText";
import { plainText } from "@com.synergy/frontend-backend-dashboard/builder/textFormat";
import {
  type Acceptance,
  acceptanceContent,
  signingProblems,
} from "@com.synergy/frontend-backend-dashboard/documents/acceptance";
import { acceptanceChecks } from "@com.synergy/frontend-backend-dashboard/documents/serviceSheets";
import { extraServiceContent } from "@com.synergy/frontend-backend-dashboard/documents/extraServiceContent";
import type { FinishInput } from "@com.synergy/frontend-backend-dashboard/documents/finishSigned";
import {
  checksumOf,
  findAcceptance,
  readAcceptances,
  readSigned,
} from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import {
  type SignedContent,
  type SignedKind,
  signedRow,
} from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import { acceptedOffer } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import type { ExtraService } from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import { readExtraServices } from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import { dashboardLinks } from "@com.synergy/frontend-backend-dashboard/participants";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  omitFields,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { chosenServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { json } from "../../../_auth";
import { requireFeature } from "../../../_features";
import { linkLocale } from "../../../_invitations";
import { type OrderGate, openOrder } from "../../../_order";
import { nameOf } from "../../../_people";
import { forbidden, notFound } from "../../../_submitWrite";
import { refuse } from "../../../partners/_prices";

export const changedMeanwhile = (
  error = "Das hat gerade jemand geändert. Bitte die Seite neu laden."
) => json({ success: false, error }, 409);

/** Office, Monteure, and the customer for what they sign themselves. */
export const openSignatures = (
  req: NextRequest,
  submitId: string,
  otherIds?: string[]
) =>
  openOrder(
    req,
    submitId,
    "signatures",
    ["office", "crew", "customer"],
    otherIds
  );

/** On site that is the Monteur; in the office whoever may write here. */
export const mayWrite = ({ role, mayManage }: OrderGate): boolean =>
  role === "crew" || (role === "office" && mayManage);

/** For writing an Abnahmeprotokoll: never the customer. */
export async function openAcceptance(
  req: NextRequest,
  { id, acceptanceId }: { id: string; acceptanceId?: string }
): Promise<
  { gate: OrderGate; acceptance: Acceptance | null } | { error: Response }
> {
  const gate = await openSignatures(
    req,
    id,
    acceptanceId ? [acceptanceId] : []
  );
  if ("error" in gate) return gate;
  if (!mayWrite(gate)) return { error: forbidden() };
  if (!acceptanceId) return { gate, acceptance: null };
  const acceptance = await findAcceptance(gate.submitId, acceptanceId);
  return acceptance ? { gate, acceptance } : { error: notFound() };
}

/** Name, customer and address of the Anfrage, as they stand on the paper. */
export async function projectFacts(submitId: string) {
  const submit = await Submit.findById(
    submitId,
    `${SUBMIT_HEADING_FIELDS} emailAddress services`
  ).lean<{
    services?: unknown;
    title?: string | null;
    data?: unknown;
    manual?: unknown;
    emailAddress?: string | null;
  }>();
  const fields = extractSubmitFields({ ...submit, title: "" });
  return {
    project: submit ? submitHeading(submit) : "Projekt",
    customer: fields.customerName,
    address: fields.address.replace(/\s*\n\s*/g, ", "),
    components: fields.components,
    email: (submit?.emailAddress ?? fields.email).trim(),
    chosen: submit?.services,
  };
}

/** Everything of the Anfrage that is signed or waits for it. */
export async function answerWithSignatures(
  gate: OrderGate,
  more: Record<string, unknown> = {},
  status = 200
): Promise<Response> {
  const { submitId, role, ctx } = gate;
  const signed = (await readSigned(submitId)).map(signedRow);
  if (role === "customer") {
    return json(
      {
        success: true,
        data: { mayWrite: false, signed, drafts: [], start: null, ...more },
      },
      status
    );
  }
  const [acceptances, facts, offer, { defectDays }] = await Promise.all([
    readAcceptances(submitId),
    projectFacts(submitId),
    acceptedOffer(submitId),
    featureConfig("signatures"),
  ]);
  const services = await chosenServices({ services: facts.chosen });
  const checks = acceptanceChecks(services);
  return json(
    {
      success: true,
      data: {
        mayWrite: mayWrite(gate),
        signed,
        drafts: acceptances
          .filter(({ signedAt }) => !signedAt)
          .map((acceptance) => ({
            ...omitFields(acceptance, ["createdBy", "submitId", "signedAt"]),
            mayDelete:
              mayWrite(gate) &&
              (gate.mayManage || acceptance.createdBy === ctx.dbUserId),
          })),
        /** What a new Abnahmeprotokoll begins with. */
        start: {
          day: todayInVienna(),
          place: facts.address,
          people: "",
          scope:
            offer?.content.title ||
            facts.components.join(", ") ||
            (checks.length ? services.map(({ name }) => name).join(", ") : ""),
          result: null,
          remarks: "",
          defects: [],
          ...(checks.length ? { checks } : {}),
        },
        defectDays,
        ...more,
      },
    },
    status
  );
}

export type Signable = {
  kind: SignedKind;
  itemId: string;
  content: SignedContent;
  hash: string;
  /** In the fields for the names. */
  names: { customer: string; company: string };
  place: string;
} & (
  | { kind: "acceptance"; acceptance: Acceptance }
  | { kind: "extraService"; service: ExtraService }
);

/**
 * What this user could have signed right now, exactly as it will be stored;
 * else the answer that says why not.
 */
export async function openSignable(
  gate: OrderGate,
  kind: SignedKind,
  itemId: string
): Promise<Signable | { error: Response }> {
  const { submitId, role, ctx } = gate;
  // On the phone of the company the customer signs in front of them.
  const isOwn = role === "customer";
  const facts = await projectFacts(submitId);
  const companyName = isOwn ? "" : await nameOf(ctx.dbUserId);
  const names = { customer: facts.customer, company: companyName };
  const statement = async (key: "acceptanceStatement" | "extraStatement") => {
    const words = await companyWords(key);
    return plainText(words.body, {
      ...words.common,
      "projekt.name": facts.project,
      "kunde.name": facts.customer,
    });
  };
  const sealed = <T extends SignedContent>(content: T) => ({
    itemId,
    content,
    hash: checksumOf(content, { submitId, kind, itemId }),
    names,
    place: facts.address,
  });

  if (kind === "acceptance") {
    if (isOwn || !mayWrite(gate)) return { error: forbidden() };
    const acceptance = await findAcceptance(submitId, itemId);
    if (!acceptance) return { error: notFound() };
    if (acceptance.signedAt) {
      return { error: changedMeanwhile("Das ist schon unterschrieben.") };
    }
    const errors = signingProblems(acceptance);
    if (Object.keys(errors).length) {
      return {
        error: refuse(errors, "Im Protokoll fehlt noch etwas."),
      };
    }
    const content = acceptanceContent(
      acceptance,
      facts,
      await statement("acceptanceStatement")
    );
    return {
      kind,
      acceptance,
      ...sealed(content),
      place: acceptance.place || facts.address,
    };
  }

  const off = await requireFeature("extraServices");
  if (off) return { error: off };
  if (!isOwn && !mayWrite(gate)) return { error: forbidden() };
  const service = (await readExtraServices(submitId)).find(
    (entry) => entry._id === itemId
  );
  if (!service || (isOwn && !service.sharedAt)) return { error: notFound() };
  if (service.confirmed) {
    return { error: changedMeanwhile("Das ist schon bestätigt.") };
  }
  if (!service.sharedAt) {
    return {
      error: changedMeanwhile(
        "Zuerst muss das Büro die Zusatzleistung prüfen und dem Kunden zeigen."
      ),
    };
  }
  return {
    kind,
    service,
    ...sealed(
      extraServiceContent(service, facts, await statement("extraStatement"))
    ),
  };
}

/** For PDF, Abschlussmappe and mail (`finishSigned`). */
export async function finishInput(
  req: NextRequest,
  gate: OrderGate,
  locale: string
): Promise<FinishInput> {
  const { origin } = req.nextUrl;
  const facts = await projectFacts(gate.submitId);
  return {
    to: facts.email,
    project: facts.project,
    url: dashboardLinks({
      origin: await linkOrigin(origin),
      locale: linkLocale(locale),
      submitId: gate.submitId,
    }).projectUrl,
    origin,
    by: personAuthor(gate.ctx),
  };
}
