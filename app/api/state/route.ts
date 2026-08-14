import { getSnapshot, replaceState, resetState } from "@/db/repository";
import { errorResponse, readJson } from "@/lib/server/http";
import { savedStateInputSchema } from "@/lib/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(getSnapshot());
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const input = savedStateInputSchema.parse(await readJson(request));
    return Response.json(replaceState(input));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE() {
  try {
    return Response.json(resetState());
  } catch (error) {
    return errorResponse(error);
  }
}
