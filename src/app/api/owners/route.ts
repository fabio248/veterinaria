import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { ownerService } from "@/modules/owners/service/owner.service";
import { createOwnerSchema } from "@/modules/owners/schema/owner.schema";

export async function GET() {
  const owners = await ownerService.list();
  return NextResponse.json(owners);
}

export async function POST(request: NextRequest) {
  try {
    const body = createOwnerSchema.parse(await request.json());
    const owner = await ownerService.create(body);
    return NextResponse.json(owner, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    throw error;
  }
}
