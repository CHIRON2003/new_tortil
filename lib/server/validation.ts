import { z } from "zod";
import { createEqualShares } from "@/lib/money";

const idSchema = z.string().uuid();
const centsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export const personInputSchema = z.object({
  name: z.string().trim().min(1).max(50),
});

export const expenseInputSchema = z
  .object({
    description: z.string().trim().min(1).max(80),
    amountCents: centsSchema.positive(),
    paidById: idSchema,
    splitType: z.enum(["equal", "exact"]),
    shares: z
      .array(
        z.object({
          personId: idSchema,
          amountCents: centsSchema,
        }),
      )
      .min(1),
  })
  .superRefine((expense, context) => {
    const participantIds = expense.shares.map((share) => share.personId);
    if (new Set(participantIds).size !== participantIds.length) {
      context.addIssue({
        code: "custom",
        path: ["shares"],
        message: "A participant can appear only once.",
      });
    }

    const total = expense.shares.reduce(
      (sum, share) => sum + share.amountCents,
      0,
    );
    if (total !== expense.amountCents) {
      context.addIssue({
        code: "custom",
        path: ["shares"],
        message: "Shares must total the expense amount exactly.",
      });
    }

    if (expense.splitType === "equal") {
      const canonical = createEqualShares(expense.amountCents, participantIds);
      if (
        canonical.some(
          (share, index) =>
            share.amountCents !== expense.shares[index]?.amountCents,
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["shares"],
          message: "Equal shares do not match the canonical rounded split.",
        });
      }
    }
  });

export const savedStateInputSchema = z.object({
  people: z.array(
    z.object({
      id: idSchema,
      name: z.string().trim().min(1).max(50),
    }),
  ),
  expenses: z.array(
    expenseInputSchema.extend({
      id: idSchema,
      createdAt: z.string().datetime(),
    }),
  ),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type SavedStateInput = z.infer<typeof savedStateInputSchema>;

export function normalizeName(name: string) {
  const cleanName = name.trim().replace(/\s+/g, " ");
  return {
    name: cleanName,
    normalizedName: cleanName.toLocaleLowerCase("en"),
  };
}
