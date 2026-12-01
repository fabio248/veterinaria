/**
 * Demo data for the arrival + queue flows: colliding pet names (5× Canela,
 * 3× Chelita), owners with several pets, people without phone or DUI, estimated
 * ages, and hand-typed paper expediente numbers — including `<year>-3`, which the
 * auto allocator must skip.
 *
 * Called by prisma/seed.ts after the roles and dev users exist (never in production; Vercel previews are allowed).
 * Skips itself when the database already has patients.
 */
import { PatientSex, PatientSpecies } from '@/generated/prisma/enums'
import { runAudited } from '@/lib/audit/audited'
import type { AuditContext } from '@/lib/audit/types'
import { prisma } from '@/lib/prisma'
import { clinicToday, clinicYear } from '@/lib/time/clinic-date'
import { personService } from '@/modules/people/service/person.service'
import { AGE_UNIT, estimateBirthDate, type AgeUnit } from '@/modules/patients/age'
import { patientService } from '@/modules/patients/service/patient.service'

const { DOG, CAT, BIRD, RABBIT, OTHER } = PatientSpecies
const { MALE, FEMALE, UNKNOWN } = PatientSex

/** Appends the DUI check digit to 8 digits. */
function dui(eightDigits: string): string {
  let sum = 0
  for (let i = 0; i < 8; i++) sum += Number(eightDigits[i]) * (9 - i)
  return `${eightDigits}-${(10 - (sum % 10)) % 10}`
}

type PetSeed = {
  name: string
  species: PatientSpecies
  speciesOther?: string
  sex: PatientSex
  breed?: string
  age?: [number, AgeUnit]
  weightKg?: number
  /** Hand-typed paper number; omitted = auto `YYYY-n`. */
  paperNumber?: string
}

type OwnerSeed = {
  firstNames: string
  lastNames: string
  phone?: string
  dui?: string
  email?: string
  address?: string
  pets: PetSeed[]
}

const year = clinicYear()

const OWNERS: OwnerSeed[] = [
  {
    firstNames: 'María Elena', lastNames: 'López Hernández', phone: '7123-5512', dui: dui('04512345'),
    email: 'maria.lopez@example.com', address: 'Col. Escalón, San Salvador',
    pets: [
      { name: 'Canela', species: DOG, sex: FEMALE, breed: 'Mestiza', age: [4, AGE_UNIT.YEARS], weightKg: 12.5, paperNumber: `${year}-3` },
      { name: 'Max', species: DOG, sex: MALE, breed: 'Labrador', age: [6, AGE_UNIT.YEARS], weightKg: 28.4 },
    ],
  },
  {
    firstNames: 'Rosa Idalia', lastNames: 'Alvarado', phone: '7890-0921',
    pets: [{ name: 'Canela', species: DOG, sex: FEMALE, breed: 'Chihuahua', age: [2, AGE_UNIT.YEARS], weightKg: 3.1 }],
  },
  {
    firstNames: 'Ana Gabriela', lastNames: 'Ramírez Castro', phone: '7345-7788', dui: dui('01928374'),
    pets: [
      { name: 'Canela', species: CAT, sex: FEMALE, breed: 'Doméstico pelo corto', age: [3, AGE_UNIT.YEARS], weightKg: 4.2, paperNumber: `${year - 1}-88` },
      { name: 'Mishi', species: CAT, sex: FEMALE, age: [7, AGE_UNIT.YEARS], weightKg: 3.8 },
      { name: 'Bigotes', species: CAT, sex: MALE, age: [8, AGE_UNIT.MONTHS] },
    ],
  },
  {
    firstNames: 'José Antonio', lastNames: 'López Martínez', phone: '7234-1188',
    pets: [{ name: 'Canela', species: DOG, sex: FEMALE, breed: 'Criolla', age: [9, AGE_UNIT.YEARS], weightKg: 15 }],
  },
  {
    firstNames: 'Douglas Ernesto', lastNames: 'Flores', dui: dui('03344556'),
    pets: [{ name: 'Canela', species: DOG, sex: FEMALE, breed: 'Pitbull', age: [1, AGE_UNIT.YEARS], paperNumber: 'A-123' }],
  },
  {
    firstNames: 'Sonia Magdalena', lastNames: 'Martínez', phone: '7567-2201',
    pets: [
      { name: 'Chelita', species: DOG, sex: FEMALE, breed: 'Poodle', age: [5, AGE_UNIT.YEARS], weightKg: 6.2 },
      { name: 'Toby', species: DOG, sex: MALE, breed: 'Chihuahua', age: [10, AGE_UNIT.YEARS], weightKg: 2.9 },
    ],
  },
  {
    firstNames: 'Carlos Alberto', lastNames: 'Mejía Guevara', phone: '7456-3390',
    pets: [{ name: 'Chelita', species: CAT, sex: FEMALE, age: [2, AGE_UNIT.YEARS] }],
  },
  {
    firstNames: 'Karla Verónica', lastNames: 'Guevara', phone: '7901-2345', email: 'karla.guevara@example.com',
    pets: [
      { name: 'Chelita', species: DOG, sex: FEMALE, breed: 'Schnauzer', age: [3, AGE_UNIT.YEARS], paperNumber: '245' },
      { name: 'Simba', species: CAT, sex: MALE, breed: 'Doméstico pelo largo', age: [5, AGE_UNIT.YEARS], weightKg: 5 },
    ],
  },
  {
    // Elderly owner with no phone and no DUI: only the name finds her.
    firstNames: 'Teresa de Jesús', lastNames: 'Peña',
    pets: [{ name: 'Domi', species: DOG, sex: MALE, breed: 'Criollo', age: [12, AGE_UNIT.YEARS] }],
  },
  {
    firstNames: 'Wilfredo Alexander', lastNames: 'Pérez Landaverde', phone: '7012-3456', dui: dui('05566778'),
    pets: [
      { name: 'Domi', species: CAT, sex: FEMALE, age: [0, AGE_UNIT.MONTHS] },
      { name: 'Copito', species: RABBIT, sex: UNKNOWN, age: [1, AGE_UNIT.YEARS], weightKg: 1.6 },
    ],
  },
  {
    firstNames: 'Óscar Iván', lastNames: 'Landaverde', phone: '7678-9012',
    pets: [
      { name: 'Luna', species: DOG, sex: FEMALE, breed: 'Golden Retriever', age: [1, AGE_UNIT.YEARS], weightKg: 25 },
      { name: 'Rocky', species: DOG, sex: MALE, breed: 'Pitbull', age: [8, AGE_UNIT.MONTHS], weightKg: 22.1 },
    ],
  },
  {
    firstNames: 'Daniela', lastNames: 'Rivas Orellana', phone: '7789-0123',
    pets: [
      { name: 'Luna', species: CAT, sex: FEMALE, age: [4, AGE_UNIT.YEARS] },
      { name: 'Nube', species: BIRD, sex: UNKNOWN, breed: 'Perico australiano', age: [2, AGE_UNIT.YEARS] },
    ],
  },
  {
    firstNames: 'Kevin Alexis', lastNames: 'Hernández', phone: '7111-4040',
    pets: [{ name: 'Nina', species: OTHER, speciesOther: 'Hámster', sex: FEMALE, age: [6, AGE_UNIT.MONTHS] }],
  },
  {
    firstNames: 'Marta Alicia', lastNames: 'Henríquez', phone: '7222-8080', dui: dui('02233445'),
    pets: [{ name: 'Firulais', species: DOG, sex: MALE, breed: 'Criollo', weightKg: 18 }],
  },
  {
    // Has a person record but no pets yet («Nueva mascota para …»).
    firstNames: 'Roberto Carlos', lastNames: 'Aguilar', phone: '7333-6060',
    pets: [],
  },
]

/** Creates the demo people and patients as the seeded admin, through the bitácora like any other write. */
export async function seedDemoData(ctx: AuditContext) {
  const existing = await prisma.patient.count()
  if (existing > 0) {
    console.log(`Demo data skipped: the database already has ${existing} patients`)
    return
  }

  const today = clinicToday()

  // Paper numbers first, so the auto allocator meets `<year>-3` already taken.
  const ownersByIndex = await Promise.all(
    OWNERS.map((owner) =>
      runAudited((tx) =>
        personService.create(tx, ctx, {
          firstNames: owner.firstNames,
          lastNames: owner.lastNames,
          phone: owner.phone,
          dui: owner.dui,
          email: owner.email,
          address: owner.address,
        }),
      ),
    ),
  )

  const pets = OWNERS.flatMap((owner, index) => owner.pets.map((pet) => ({ pet, ownerId: ownersByIndex[index].id })))
  const ordered = [...pets.filter(({ pet }) => pet.paperNumber), ...pets.filter(({ pet }) => !pet.paperNumber)]

  // Sequential: auto numbers come out in a stable, readable order.
  for (const { pet, ownerId } of ordered) {
    await patientService.create(
      {
        fileNumber: pet.paperNumber ?? null,
        name: pet.name,
        species: pet.species,
        speciesOther: pet.speciesOther,
        sex: pet.sex,
        breed: pet.breed,
        birthDate: pet.age ? estimateBirthDate(today, pet.age[0], pet.age[1]) : undefined,
        birthDateEstimated: pet.age !== undefined,
        weightKg: pet.weightKg,
        ownerId,
      },
      ctx,
    )
  }

  const patients = await prisma.patient.findMany({
    orderBy: { createdAt: 'asc' },
    select: { fileNumber: true, name: true },
  })
  console.log(`Seeded ${ownersByIndex.length} people and ${patients.length} patients:`)
  console.log(patients.map((p) => `  ${p.fileNumber.padEnd(10)} ${p.name}`).join('\n'))
}
