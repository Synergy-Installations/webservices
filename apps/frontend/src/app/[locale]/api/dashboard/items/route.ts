import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Item from "@com.synergy/frontend-backend-dashboard/item";
import { NextRequest } from "next/server";
import { requireAdmin, requireUser } from "../_auth";
import { companyRoute } from "../_company";

async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const items = await Item.find({});
    return new Response(JSON.stringify({ success: true, data: items }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ success: false }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}

async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const data = await req.json();
    const item = await Item.create(data);
    return new Response(JSON.stringify({ success: true, data: item }), {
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

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
