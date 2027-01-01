import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Item from "@com.synergy/frontend-backend-dashboard/item";
import { NextRequest } from "next/server";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { clerkClient } from "@clerk/nextjs/server";
import { getAuth } from "@clerk/nextjs/server"; // Ensure you have this package installed
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { getAccessContextForUserId } from "../_auth";
import { listFromOtherCompanies } from "../_ownProjects";
import { readableSubmitsFilter } from "../_readableSubmits";
import { withCurrentSteps } from "../_currentStep";
import { withListFields } from "../_customFields";
import { createSubmit } from "../_createSubmit";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { customerFromForm } from "@com.synergy/frontend-backend-dashboard/invitations";
import { uploadsToKeep } from "@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore";
import { companyRoute, publicRoute } from "../_company";

async function handleGet(req: NextRequest) {
  const { userId } = getAuth(req); // Get the authenticated user's ID from the session

  if (!userId) {
    return new Response(
      JSON.stringify({ success: false, error: "Unauthorized" }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }

  const client = await clerkClient();
  const user = await client.users.getUser(userId);

  await dbConnect();

  try {
    const ctx = await getAccessContextForUserId(user.id);
    // Only *verified* addresses may claim an inquiry by e-mail.
    const getEmailAddresses = async () =>
      user.emailAddresses
        .filter((email) => email.verification?.status === "verified")
        .map((email) => email.emailAddress);
    // The status of each Anfrage is its current step (one query for all).
    const list = async (viewer: AccessContext) =>
      withListFields(
        await withCurrentSteps(
          await Submit.find(
            await readableSubmitsFilter(viewer, getEmailAddresses)
          )
        ),
        viewer,
        getEmailAddresses
      );
    const [own, elsewhere] = await Promise.all([
      list(ctx),
      listFromOtherCompanies(ctx, getEmailAddresses, list),
    ]);
    const items = [...own, ...elsewhere];
    return new Response(JSON.stringify({ success: true, data: items }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ success: false }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}

/**
 * Create an inquiry. Unauthenticated on purpose (the website funnel), so only
 * the inquiry's own content is accepted — never `members`, ids or timestamps,
 * which previously let anyone create a Submit with themselves as member.
 * Never `visibility` either: an Anfrage is never public (see canReadSubmit).
 * Nor the old free-text `status`: the status of an Anfrage is its current
 * step (`currentStepId`), at first the first step of its template.
 * Which of its files stay with it is decided here, too (`uploadsToKeep`).
 * The e-mail address is required here (the model allows none for Anfragen
 * entered by hand, see submits/manual).
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  try {
    const body = await req.json();
    if (typeof body?.emailAddress !== "string" || !body.emailAddress.trim()) {
      return new Response(
        JSON.stringify({ success: false, error: "E-Mail-Adresse fehlt." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    const limited = await limitReached("funnel-submit", req, params.locale);
    if (limited) return limited;

    await dbConnect();
    // Members, steps and `source` like every new Anfrage (_createSubmit).
    const { _id } = await createSubmit({
      source: "funnel",
      data: body?.data,
      emailAddress: body.emailAddress,
      title: typeof body?.title === "string" ? body.title : null,
      person: customerFromForm(body?.data),
      keptUploads: await uploadsToKeep(body?.data),
    });
    // Only the id: the funnel needs nothing else, and the members would
    // tell whether the e-mail address has an account.
    return new Response(JSON.stringify({ success: true, data: { _id } }), {
      status: 201,
      headers: {
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}

export const GET = companyRoute(handleGet, { inClosed: true });
export const POST = publicRoute(handlePost);
