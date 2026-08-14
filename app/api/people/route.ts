import { createPerson } from "@/db/repository";
import { errorResponse, readJson } from "@/lib/server/http";
import { personInputSchema } from "@/lib/server/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = personInputSchema.parse(await readJson(request));
    return Response.json(createPerson(input.name), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
