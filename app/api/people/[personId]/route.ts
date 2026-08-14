import { deletePerson } from "@/db/repository";
import { errorResponse } from "@/lib/server/http";

export const runtime = "nodejs";

interface Context {
  params: Promise<{ personId: string }>;
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { personId } = await context.params;
    return Response.json(deletePerson(personId));
  } catch (error) {
    return errorResponse(error);
  }
}
