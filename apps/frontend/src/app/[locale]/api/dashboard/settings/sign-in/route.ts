import { NextRequest } from "next/server";
import { ADMIN_RIGHTS } from "@com.synergy/frontend-backend-dashboard/access";
import { companyLimits } from "@com.synergy/frontend-backend-dashboard/billing/limits";
import { PLAN_HINT } from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import { OutsideError } from "@com.synergy/frontend-backend-dashboard/companies/outside";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  membersComingViaCompany,
  membersWithRights,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  isSignInProvider,
  parseMailDomain,
  parseMetadata,
  parseSignInRules,
  signInStage,
} from "@com.synergy/frontend-backend-dashboard/portal/signInRules";
import {
  loadSignIn,
  proveMailDomain,
  saveMailDomain,
  saveSignInRules,
} from "@com.synergy/frontend-backend-dashboard/portal/signInStore";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import {
  changeConnection,
  createConnection,
  endCompanySignIn,
  SignInRefused,
} from "../../_companySignIn";
import { requireFeature } from "../../_features";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";
import { answerSignIn } from "./_answer";

const YES_NO = (value: boolean) => (value ? "ja" : "nein");

async function openSignIn(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("singleSignOn");
  if (off) return { error: off };
  // The people of SYNERGIE are looked after at Clerk itself.
  return gate.ctx.isOperator
    ? { error: json({ success: false, error: "Not found" }, 404) }
    : gate;
}

/** The sentence for whatever went wrong outside. */
function signInFailed(error: unknown): Response {
  if (error instanceof OutsideError) {
    return json(
      {
        success: false,
        error:
          "Das Prüfen hat gerade nicht geklappt. Bitte versuchen Sie es gleich noch einmal.",
      },
      503
    );
  }
  if (error instanceof SignInRefused) {
    return json(
      {
        success: false,
        error:
          error.status === 400 || error.status === 422
            ? "Der Anmeldedienst hat das nicht angenommen. Bitte prüfen Sie Ihre Angaben."
            : "Das geht bei uns gerade nicht. Bitte schreiben Sie SYNERGIE.",
        code: "SIGN_IN_REFUSED",
      },
      502
    );
  }
  return failed(error);
}

/** How far it is, and what to type where. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await openSignIn(req);
  if ("error" in gate) return gate.error;
  try {
    return await answerSignIn();
  } catch (error) {
    return failed(error);
  }
}

/**
 * One step after the other: `{ action: "domain", domain }`, "check" (the DNS
 * entry), `{ action: "provider", provider }`, `{ action: "metadata",
 * metadataUrl }` or `{ …, metadata }` (the file), "activate", "pause".
 */
async function handlePost(req: NextRequest) {
  const gate = await openSignIn(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const record = (key: string, before: string | null, after: string | null) =>
    recordSettings(ctx, "signIn", [{ key, before, after }]);
  try {
    if (!(await companyLimits()).singleSignOn && body.action !== "pause") {
      return refuse({
        domain: `Das ist in Ihrem Paket nicht enthalten. ${PLAN_HINT}`,
      });
    }
    const { signIn } = await loadSignIn();
    const stage = signInStage(signIn);
    const connectionId = signIn?.connectionId;

    if (body.action === "domain") {
      if (connectionId) return badRequest();
      const domain = parseMailDomain(body.domain);
      if ("error" in domain) return refuse({ domain: domain.error });
      if (domain.value !== signIn?.domain) {
        await saveMailDomain(domain.value);
        await record("Domain", signIn?.domain ?? null, domain.value);
      }
      return await answerSignIn();
    }
    if (!signIn) return badRequest();
    if (body.action === "check") {
      if (stage !== "proof") return await answerSignIn();
      const outcome = await proveMailDomain(signIn);
      if (outcome === "missing") {
        return refuse({
          entry:
            "Der Eintrag ist noch nicht zu sehen. Bei manchen Anbietern dauert das einige Stunden.",
        });
      }
      if (outcome === "taken") {
        return refuse({
          entry:
            "Diese Domain verwendet schon eine andere Firma. Wenn sie Ihnen gehört, schreiben Sie bitte SYNERGIE.",
        });
      }
      await record("Domain bestätigt", null, signIn.domain);
      return await answerSignIn();
    }
    if (body.action === "provider") {
      if (stage !== "provider" || !isSignInProvider(body.provider)) {
        return badRequest();
      }
      await createConnection(
        (await companyIdentity()).name,
        signIn.domain,
        body.provider
      );
      await record("Verbindung", null, "angelegt");
      return await answerSignIn();
    }
    if (!connectionId) return badRequest();
    if (body.action === "metadata") {
      const metadata = parseMetadata(body);
      if ("error" in metadata) return refuse({ metadataUrl: metadata.error });
      await changeConnection(connectionId, metadata.value);
      await record(
        "Adresse des Anbieters",
        signIn.metadataUrl || null,
        "metadataUrl" in metadata.value ? metadata.value.metadataUrl : "Datei"
      );
      return await answerSignIn();
    }
    if (body.action === "activate" || body.action === "pause") {
      const isActive = body.action === "activate";
      if (isActive && stage !== "ready") return badRequest();
      // Without the connection nobody could sign in the way it asks for.
      if (!isActive && signIn.only) {
        return refuse({
          only: "Bitte zuerst „Nur noch mit dem Firmenkonto“ ausschalten.",
        });
      }
      await changeConnection(connectionId, { isActive });
      await record("Eingeschaltet", YES_NO(signIn.isActive), YES_NO(isActive));
      return await answerSignIn();
    }
    return badRequest();
  } catch (error) {
    return signInFailed(error);
  }
}

/** `{ role, only, emergencyIds }`: who comes in, and how. */
async function handlePut(req: NextRequest) {
  const gate = await openSignIn(req);
  if ("error" in gate) return gate.error;
  try {
    const [{ signIn }, admins, viaCompany] = await Promise.all([
      loadSignIn(),
      membersWithRights(ADMIN_RIGHTS),
      membersComingViaCompany(),
    ]);
    if (!signIn) return badRequest();
    const parsed = parseSignInRules(
      await readJsonBody(req),
      admins.map(({ userId }) => userId)
    );
    if ("errors" in parsed) return refuse(parsed.errors);
    const { value } = parsed;
    if (value.only && !(signIn.isActive && viaCompany.size)) {
      return refuse({
        only: "Das geht erst, wenn sich jemand aus Ihrer Firma einmal damit angemeldet hat.",
      });
    }
    // Otherwise whoever saves this would be outside in the next moment.
    const me = gate.ctx.dbUserId;
    if (
      value.only &&
      !viaCompany.has(me) &&
      !value.emergencyIds.includes(me) &&
      !gate.ctx.support
    ) {
      return refuse({
        emergencyIds:
          "Sie selbst haben sich noch nie mit dem Firmenkonto angemeldet. Bitte wählen Sie sich auch aus.",
      });
    }
    await saveSignInRules(value);
    await recordSettings(
      gate.ctx,
      "signIn",
      [
        { key: "Neue Leute sind", before: signIn.role, after: value.role },
        {
          key: "Nur noch mit dem Firmenkonto",
          before: YES_NO(signIn.only),
          after: YES_NO(value.only),
        },
        {
          key: "Notzugang (Personen)",
          before: signIn.emergencyIds.length,
          after: value.emergencyIds.length,
        },
      ].filter(({ before, after }) => before !== after)
    );
    return await answerSignIn();
  } catch (error) {
    return failed(error);
  }
}

/** Ends it; everybody stays and signs in with their e-mail address again. */
async function handleDelete(req: NextRequest) {
  const gate = await openSignIn(req);
  if ("error" in gate) return gate.error;
  try {
    const { signIn } = await loadSignIn();
    await endCompanySignIn();
    if (signIn) {
      await recordSettings(gate.ctx, "signIn", [
        { key: "Domain", before: signIn.domain, after: null },
      ]);
    }
    return await answerSignIn();
  } catch (error) {
    return signInFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { ownOnly: true });
export const PUT = companyRoute(handlePut, { ownOnly: true });
export const DELETE = companyRoute(handleDelete, { ownOnly: true });
