import { createExpense } from "@/db/repository";
import { errorResponse, readJson } from "@/lib/server/http";
import { expenseInputSchema } from "@/lib/server/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = expenseInputSchema.parse(await readJson(request));
    return Response.json(createExpense(input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
