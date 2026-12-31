import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { NextRequest } from "next/server";
import { Webhook } from "svix";
import { headers } from "next/headers";
import { WebhookEvent } from "@clerk/nextjs/server";
import CompanyMember from "@com.synergy/frontend-backend-dashboard/models/companyMember";
import PersonalSetup from "@com.synergy/frontend-backend-dashboard/models/personalSetup";
import { acrossCompanies } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { organizationGone, settleAccount } from "../../_companySignIn";
import { linkMemberEntries } from "../../_memberAccounts";
import { withoutCompany } from "../../../../../../lib/company";

/**
 * An account through the connection of a company, or one that was taken away
 * there. Directory Sync only sends this for somebody new.
 */
const hasCompanyAccount = (user: object): boolean => {
  const { enterprise_accounts, saml_accounts } = user as {
    enterprise_accounts?: unknown[];
    saml_accounts?: unknown[];
  };
  return (
    !!enterprise_accounts?.length ||
    !!saml_accounts?.length ||
    "deprovisioned" in user
  );
};

async function handlePost(req: Request) {
  try {
    // You can find this in the Clerk Dashboard -> Webhooks -> choose the webhook
    const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SIGNING_SECRET;

    if (!WEBHOOK_SECRET) {
      throw new Error(
        "Please add WEBHOOK_SECRET from Clerk Dashboard to .env or .env.local"
      );
    }

    // Get the headers
    const headerPayload = headers();
    const svix_id = headerPayload.get("svix-id");
    const svix_timestamp = headerPayload.get("svix-timestamp");
    const svix_signature = headerPayload.get("svix-signature");

    // If there are no headers, error out
    if (!svix_id || !svix_timestamp || !svix_signature) {
      return new Response("Error occured -- no svix headers", {
        status: 400,
      });
    }

    // Get the body
    const payload = await req.json();
    const body = JSON.stringify(payload);

    // Create a new Svix instance with your secret.
    const wh = new Webhook(WEBHOOK_SECRET);

    let evt: WebhookEvent;

    // Verify the payload with the headers
    try {
      evt = wh.verify(body, {
        "svix-id": svix_id,
        "svix-timestamp": svix_timestamp,
        "svix-signature": svix_signature,
      }) as WebhookEvent;
    } catch (err) {
      console.error("Error verifying webhook:", err);
      return new Response("Error occured", {
        status: 400,
      });
    }

    // Do something with payload
    // For this guide, log payload to console
    const { id } = evt.data;
    const eventType = evt.type;

    await dbConnect();

    if (eventType === "user.created") {
      // Handle user created event
      let user = await User.findOne({ createdUserAuthId: evt.data.id });

      // Adopt the document the funnel pre-created for this (verified) e-mail
      // instead of creating a second user for the same person.
      const primary =
        evt.data.email_addresses.find(
          (e) => e.id === evt.data.primary_email_address_id
        ) ?? evt.data.email_addresses[0];
      if (!user && primary?.verification?.status === "verified") {
        const escaped = primary.email_address.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );
        user = await User.findOneAndUpdate(
          {
            emailAddress: { $regex: `^${escaped}$`, $options: "i" },
            createdUserAuthId: null,
          },
          { $set: { createdUserAuthId: evt.data.id } },
          { new: true, sort: { createdAt: -1 } }
        );
        // Memberships stored with the Mongo user id (invitations) get the
        // Clerk id too.
        if (user) {
          await linkMemberEntries(
            String(user._id),
            evt.data.id,
            primary.email_address
          );
        }
      }

      if (user) {
        console.log("User already exists, updating user...");
        // User already exists (got created using user.update?) which means the verification status of the req user might be outdated
        user = await User.findOneAndUpdate(
          { createdUserAuthId: evt.data.id },
          {
            status:
              user.verifications?.emailAddress === true
                ? "complete"
                : evt.data.email_addresses[0].verification?.status ===
                    "verified"
                  ? "complete"
                  : "incomplete",
            // Empty strings are false and will use the evt.data values
            firstName: user.firstName ? user.firstName : evt.data.first_name,
            lastName: user.lastName ? user.lastName : evt.data.last_name,
            emailAddress: user.emailAddress
              ? user.emailAddress
              : evt.data.email_addresses[0]?.email_address,
            phoneNumber: user.phoneNumber
              ? user.phoneNumber
              : evt.data.phone_numbers[0]?.phone_number,
            verifications: {
              emailAddress: user.verifications?.emailAddress
                ? user.verifications?.emailAddress
                : evt.data.email_addresses[0].verification?.status ===
                    "verified" || false,
            },
          },
          { new: true }
        );
      } else {
        console.log("User does not exist, creating new user...");
        user = await User.create({
          status:
            evt.data.email_addresses[0].verification?.status === "verified"
              ? "complete"
              : "incomplete",
          firstName: evt.data.first_name,
          lastName: evt.data.last_name,
          emailAddress: evt.data.email_addresses[0]?.email_address,
          phoneNumber: evt.data.phone_numbers[0]?.phone_number,
          verifications: {
            emailAddress:
              evt.data.email_addresses[0].verification?.status === "verified" ||
              false,
          },
          createdUserAuthId: evt.data.id,
        });
      }
      if (!user) {
        console.error("User not found");
        return new Response("User not created", { status: 404 });
      }
      if (hasCompanyAccount(evt.data)) await settleAccount(evt.data.id);
    } else if (eventType === "user.updated") {
      // Handle user updated event
      const user = await User.findOneAndUpdate(
        { createdUserAuthId: evt.data.id },
        {
          status:
            evt.data.email_addresses[0].verification?.status === "verified"
              ? "complete"
              : "incomplete",
          firstName: evt.data.first_name,
          lastName: evt.data.last_name,
          emailAddress: evt.data.email_addresses[0]?.email_address,
          // Only if the login has one: otherwise the person typed it in
          // „Persönliche Einstellungen“.
          ...(evt.data.phone_numbers[0]?.phone_number
            ? { phoneNumber: evt.data.phone_numbers[0].phone_number }
            : {}),
          verifications: {
            emailAddress:
              evt.data.email_addresses[0].verification?.status === "verified" ||
              false,
          },
          createdUserAuthId: evt.data.id,
        },
        { new: true, upsert: true }
      );
      if (!user) {
        console.error("User not found");
        return new Response("User not found", { status: 404 });
      }
      if (hasCompanyAccount(evt.data)) await settleAccount(evt.data.id);
    } else if (eventType === "user.deleted") {
      // Handle user deleted event
      const user = await User.findOneAndDelete({
        createdUserAuthId: evt.data.id,
      });
      if (!user) {
        console.error("User not found");
        return new Response("User not found", { status: 404 });
      }
      // Whatever companies the person belonged to.
      await acrossCompanies("accountDeleted", () =>
        Promise.all([
          CompanyMember.deleteMany({ userId: user._id }),
          PersonalSetup.deleteMany({ userId: user._id }),
        ])
      );
    } else if (
      eventType === "organizationMembership.created" ||
      eventType === "organizationMembership.updated" ||
      eventType === "organizationMembership.deleted"
    ) {
      // „Anmelden mit dem Firmenkonto“: looks up how it is now, so the
      // message may come twice or late.
      const accountId = evt.data.public_user_data?.user_id;
      if (accountId) await settleAccount(accountId);
    } else if (eventType === "organization.deleted") {
      if (evt.data.id) await organizationGone(evt.data.id);
    } else {
      // Handle other events
      console.log("Unhandled event type:", eventType);
      return new Response("Webhook received - Unhandled event type", {
        status: 400,
      });
    }

    return new Response("Webhook received", { status: 200 });
  } catch (err) {
    console.error("Error verifying webhook:", err);
    return new Response("Error verifying webhook", { status: 400 });
  }
}

export const POST = withoutCompany("webhook", handlePost);

// export async function GET(req: NextRequest) {
//   await dbConnect();

//   try {
//     const items = await Item.find({});
//     return new Response(JSON.stringify({ success: true, data: items }), {
//       status: 200,
//       headers: {
//         "Content-Type": "application/json",
//       },
//     });
//   } catch (error) {
//     return new Response(JSON.stringify({ success: false }), {
//       status: 400,
//       headers: {
//         "Content-Type": "application/json",
//       },
//     });
//   }
// }

// export async function POST(req: NextRequest) {
//   await dbConnect();

//   try {
//     const data = await req.json();
//     const user = await User.create(data);
//     return new Response(JSON.stringify({ success: true, data: user }), {
//       status: 201,
//       headers: {
//         "Content-Type": "application/json",
//       },
//     });
//   } catch (error) {
//     return new Response(JSON.stringify({ success: false, error: error }), {
//       status: 400,
//       headers: {
//         "Content-Type": "application/json",
//       },
//     });
//   }
// }
