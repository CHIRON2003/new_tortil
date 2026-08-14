import { deleteExpense, updateExpense } from "@/db/repository";
import { errorResponse, readJson } from "@/lib/server/http";
import { expenseInputSchema } from "@/lib/server/validation";

export const runtime = "nodejs";

interface Context {
  params: Promise<{ expenseId: string }>;
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { expenseId } = await context.params;
    const input = expenseInputSchema.parse(await readJson(request));
    return Response.json(updateExpense(expenseId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { expenseId } = await context.params;
    return Response.json(deleteExpense(expenseId));
  } catch (error) {
    return errorResponse(error);
  }
}
