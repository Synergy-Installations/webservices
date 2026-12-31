import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, requireUser } from "../../_auth";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Item from "@com.synergy/frontend-backend-dashboard/item";
import { companyRoute } from "../../_company";

async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { id } = params;
  await dbConnect();

  try {
    const items = await Item.find({ _id: id });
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

async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { id } = params;

  await dbConnect();

  try {
    const body = await req.json();
    const item = await Item.findByIdAndUpdate(id, body, {
      new: true,
      runValidators: true,
    });

    if (!item) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: item }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}

async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { id } = params;

  await dbConnect();

  try {
    const deletedItem = await Item.deleteOne({ _id: id });

    if (!deletedItem) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: {} }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
export const DELETE = companyRoute(handleDelete);
