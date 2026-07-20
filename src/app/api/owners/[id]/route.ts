import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { OwnerNotFoundError, ownerService } from "@/modules/owners/service/owner.service";
import { updateOwnerSchema } from "@/modules/owners/schema/owner.schema";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const owner = await ownerService.get(id);
    return NextResponse.json(owner);
  } catch (error) {
    if (error instanceof OwnerNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const body = updateOwnerSchema.parse(await request.json());
    const owner = await ownerService.update(id, body);
    return NextResponse.json(owner);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (error instanceof OwnerNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await ownerService.remove(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof OwnerNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}
