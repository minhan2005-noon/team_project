import { z, ZodError } from "zod";

export const DISTRICT_6_BOUNDS = {
  minLat: 10.72,
  maxLat: 10.77,
  minLng: 106.61,
  maxLng: 106.66,
} as const;

export const MIN_WATER_LEVEL_CM = 1;
export const MAX_WATER_LEVEL_CM = 300;

const nonEmptyIdSchema = (label: string) =>
  z
    .string({ error: `${label} must be a string` })
    .trim()
    .min(1, { error: `${label} cannot be empty` })
    .max(128, { error: `${label} cannot exceed 128 characters` });

const httpUrlSchema = z
  .string({ error: "URL must be a string" })
  .trim()
  .pipe(
    z.url({
      protocol: /^https?$/,
      error: "URL must be a valid HTTP or HTTPS URL",
    }),
  );

export const seedUserSchema = z.strictObject(
  {
    id: nonEmptyIdSchema("User ID"),
    name: z
      .string({ error: "User name must be a string" })
      .trim()
      .min(1, { error: "User name cannot be empty" })
      .max(100, { error: "User name cannot exceed 100 characters" }),
    email: z
      .string({ error: "Email must be a string" })
      .trim()
      .pipe(z.email({ error: "Email must be a valid email address" })),
    emailVerified: z.boolean({
      error: "emailVerified must be a boolean",
    }),
    role: z.enum(["MEMBER", "ADMIN"], {
      error: "Role must be MEMBER or ADMIN",
    }),
    image: httpUrlSchema.nullish(),
  },
  { error: "Invalid seed user payload" },
);

export const floodReportDateSchema = z.union(
  [
    z.date({ error: "createdAt must be a valid Date" }),
    z.iso
      .datetime({
        offset: true,
        error: "createdAt must be a valid ISO-8601 datetime",
      })
      .transform((value) => new Date(value)),
  ],
  { error: "createdAt must be a valid Date or ISO-8601 datetime string" },
);

export const floodReportInputSchema = z.strictObject(
  {
    latitude: z
      .number({ error: "Latitude must be a finite number" })
      .finite({ error: "Latitude must be a finite number" })
      .min(DISTRICT_6_BOUNDS.minLat, {
        error: `Latitude must be >= ${DISTRICT_6_BOUNDS.minLat} (District 6 bounds)`,
      })
      .max(DISTRICT_6_BOUNDS.maxLat, {
        error: `Latitude must be <= ${DISTRICT_6_BOUNDS.maxLat} (District 6 bounds)`,
      }),
    longitude: z
      .number({ error: "Longitude must be a finite number" })
      .finite({ error: "Longitude must be a finite number" })
      .min(DISTRICT_6_BOUNDS.minLng, {
        error: `Longitude must be >= ${DISTRICT_6_BOUNDS.minLng} (District 6 bounds)`,
      })
      .max(DISTRICT_6_BOUNDS.maxLng, {
        error: `Longitude must be <= ${DISTRICT_6_BOUNDS.maxLng} (District 6 bounds)`,
      }),
    address: z
      .string({ error: "Address must be a string" })
      .trim()
      .min(1, { error: "Address cannot be empty when provided" })
      .max(200, { error: "Address cannot exceed 200 characters" })
      .nullish(),
    waterLevelCm: z
      .number({ error: "Water level (cm) must be an integer" })
      .int({ error: "Water level (cm) must be an integer" })
      .min(MIN_WATER_LEVEL_CM, {
        error: `Water level must be at least ${MIN_WATER_LEVEL_CM} cm`,
      })
      .max(MAX_WATER_LEVEL_CM, {
        error: `Water level cannot exceed ${MAX_WATER_LEVEL_CM} cm`,
      }),
    photoUrl: httpUrlSchema.nullish(),
    description: z
      .string({ error: "Description must be a string" })
      .trim()
      .min(1, { error: "Description cannot be empty when provided" })
      .max(500, { error: "Description cannot exceed 500 characters" })
      .nullish(),
    createdAt: floodReportDateSchema.optional(),
  },
  { error: "Invalid flood report payload" },
);

export const seedFloodReportSchema = floodReportInputSchema.extend({
  id: nonEmptyIdSchema("Report ID"),
  userId: nonEmptyIdSchema("Report userId"),
  address: z
    .string({ error: "Seed report address must be a string" })
    .trim()
    .min(1, { error: "Seed report address cannot be empty" })
    .max(200, { error: "Seed report address cannot exceed 200 characters" }),
  createdAt: floodReportDateSchema,
});

export const reportVerificationInputSchema = z.strictObject(
  {
    reportId: nonEmptyIdSchema("Report ID"),
    verdict: z.enum(["TRUE", "FALSE"], {
      error: "Verdict must be TRUE or FALSE",
    }),
  },
  { error: "Invalid report verification payload" },
);

export const seedVerificationSchema = reportVerificationInputSchema.extend({
  id: nonEmptyIdSchema("Verification ID"),
  userId: nonEmptyIdSchema("Verification userId"),
  createdAt: floodReportDateSchema.optional(),
});

export const seedDatasetSchema = z
  .strictObject(
    {
      users: z
        .array(seedUserSchema, { error: "users must be an array" })
        .min(1, { error: "Seed dataset must include at least one user" }),
      reports: z
        .array(seedFloodReportSchema, { error: "reports must be an array" })
        .min(1, {
          error: "Seed dataset must include at least one flood report",
        }),
      verifications: z.array(seedVerificationSchema, {
        error: "verifications must be an array",
      }),
    },
    { error: "Invalid seed dataset payload" },
  )
  .superRefine((data, ctx) => {
    const userIds = new Set<string>();
    const userEmails = new Set<string>();

    data.users.forEach((user, index) => {
      if (userIds.has(user.id)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate user ID "${user.id}"`,
          path: ["users", index, "id"],
        });
      } else {
        userIds.add(user.id);
      }

      const normalizedEmail = user.email.trim().toLowerCase();
      if (userEmails.has(normalizedEmail)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate user email "${user.email}"`,
          path: ["users", index, "email"],
        });
      } else {
        userEmails.add(normalizedEmail);
      }
    });

    const reportIds = new Set<string>();

    data.reports.forEach((report, index) => {
      if (reportIds.has(report.id)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate report ID "${report.id}"`,
          path: ["reports", index, "id"],
        });
      } else {
        reportIds.add(report.id);
      }

      if (!userIds.has(report.userId)) {
        ctx.addIssue({
          code: "custom",
          message: `Report "${report.id}" references unknown userId "${report.userId}"`,
          path: ["reports", index, "userId"],
        });
      }
    });

    const verificationIds = new Set<string>();
    const verificationPairs = new Set<string>();

    data.verifications.forEach((verification, index) => {
      if (verificationIds.has(verification.id)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate verification ID "${verification.id}"`,
          path: ["verifications", index, "id"],
        });
      } else {
        verificationIds.add(verification.id);
      }

      if (!reportIds.has(verification.reportId)) {
        ctx.addIssue({
          code: "custom",
          message: `Verification "${verification.id}" references unknown reportId "${verification.reportId}"`,
          path: ["verifications", index, "reportId"],
        });
      }

      if (!userIds.has(verification.userId)) {
        ctx.addIssue({
          code: "custom",
          message: `Verification "${verification.id}" references unknown userId "${verification.userId}"`,
          path: ["verifications", index, "userId"],
        });
      }

      const pairKey = `${verification.reportId}::${verification.userId}`;
      if (verificationPairs.has(pairKey)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate verification pair (reportId="${verification.reportId}", userId="${verification.userId}")`,
          path: ["verifications", index],
        });
      } else {
        verificationPairs.add(pairKey);
      }
    });
  });

export type SeedUser = z.infer<typeof seedUserSchema>;
export type FloodReportInput = z.infer<typeof floodReportInputSchema>;
export type SeedFloodReport = z.infer<typeof seedFloodReportSchema>;
export type ReportVerificationInput = z.infer<
  typeof reportVerificationInputSchema
>;
export type SeedVerification = z.infer<typeof seedVerificationSchema>;
export type SeedDataset = z.infer<typeof seedDatasetSchema>;

export function validateSeedDataset(input: unknown): SeedDataset {
  return seedDatasetSchema.parse(input);
}

export { ZodError };
