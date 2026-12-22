import type { ZodType } from "zod";
import { NextResponse } from "next/server";
import { getSession } from "@/app/config/auth";
import type { Session } from "next-auth";

export type ApiRole = "ADMIN" | "MANAGER" | "DATA_ENTRY";

export type AuthResult =
  | { session: Session; response?: never }
  | { session?: never; response: NextResponse };

export async function requireRole(...roles: ApiRole[]): Promise<AuthResult> {
  const session = await getSession();
  const role = session?.user?.role as ApiRole | undefined;

  if (!session || (roles.length > 0 && (!role || !roles.includes(role)))) {
    return {
      response: NextResponse.json(
        { ok: false, message: "Unauthorized" },
        { status: 401 }
      ),
    };
  }

  return { session };
}

export type JsonResult<T> =
  | { data: T; response?: never }
  | { data?: never; response: NextResponse };

export async function parseJson<T>(
  request: Request,
  schema: ZodType<T>
): Promise<JsonResult<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      response: NextResponse.json(
        { ok: false, message: "Invalid JSON", errors: {}, validation: "INVALID_JSON" },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { ok: false, errors: parsed.error.format(), message: "Validation failed" },
        { status: 400 }
      ),
    };
  }

  return { data: parsed.data };
}

export function jsonError(
  message: string,
  status = 500,
  extra?: Record<string, unknown>
) {
  return NextResponse.json({ ok: false, message, ...extra }, { status });
}

export function getPrismaErrorDetails(
  error: unknown
): { code: string; target: string[] } | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;

  if (typeof error.code !== "string") return undefined;
  const meta = "meta" in error ? error.meta : undefined;
  const target =
    meta && typeof meta === "object" && "target" in meta && Array.isArray(meta.target)
      ? meta.target.filter((item): item is string => typeof item === "string")
      : [];

  return { code: error.code, target };
}

export function handlePrismaError(error: unknown): NextResponse | undefined {
  const details = getPrismaErrorDetails(error);
  if (!details) return undefined;

  const { code } = details;
  if (code === "P2002") {
    return jsonError("A record with those unique values already exists", 409);
  }
  if (code === "P2025") {
    return jsonError("Record not found", 404);
  }
  return undefined;
}

export function handleApiError(
  error: unknown,
  context: string,
  fallbackMessage = "Server error",
  extra?: Record<string, unknown>
): NextResponse {
  console.error(context, error);
  return handlePrismaError(error) ?? jsonError(fallbackMessage, 500, extra);
}
