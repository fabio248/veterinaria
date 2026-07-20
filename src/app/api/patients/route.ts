import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { patientService } from "@/modules/patients/service/patient.service";
import { createPatientSchema } from "@/modules/patients/schema/patient.schema";
import { OwnerNotFoundError } from "@/modules/owners/service/owner.service";

export async function GET(request: NextRequest) {
  const ownerId = request.nextUrl.searchParams.get("ownerId") ?? undefined;
  const patients = await patientService.list(ownerId);
  return NextResponse.json(patients);
}

export async function POST(request: NextRequest) {
  try {
    const body = createPatientSchema.parse(await request.json());
    const patient = await patientService.create(body);
    return NextResponse.json(patient, { status: 201 });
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
