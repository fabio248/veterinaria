import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { PatientNotFoundError, patientService } from "@/modules/patients/service/patient.service";
import { updatePatientSchema } from "@/modules/patients/schema/patient.schema";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const patient = await patientService.get(id);
    return NextResponse.json(patient);
  } catch (error) {
    if (error instanceof PatientNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const body = updatePatientSchema.parse(await request.json());
    const patient = await patientService.update(id, body);
    return NextResponse.json(patient);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    if (error instanceof PatientNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await patientService.remove(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof PatientNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}
