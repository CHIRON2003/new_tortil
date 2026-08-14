import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.");
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return Response.json(
      { error: error.message, details: error.details },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    return Response.json(
      { error: "Request validation failed.", details: error.issues },
      { status: 400 },
    );
  }

  if (error instanceof Error && error.message.includes("UNIQUE constraint")) {
    return Response.json(
      { error: "That record already exists." },
      { status: 409 },
    );
  }

  console.error(error);
  return Response.json({ error: "Internal server error." }, { status: 500 });
}
