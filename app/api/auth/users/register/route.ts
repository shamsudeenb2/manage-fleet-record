// src/app/api/auth/users/register/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/components/lib/db";
import { hashPassword } from "@/app/lib/auth";
import { handleApiError, parseJson, requireRole } from "@/app/api/_lib/route-utils";

const RegisterSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).optional(),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .regex(/[A-Z]/, "At least one uppercase letter")
    .regex(/[a-z]/, "At least one lowercase letter")
    .regex(/[0-9]/, "At least one number")
    .regex(/[^A-Za-z0-9]/, "At least one special char"),
  role: z.enum(["ADMIN", "MANAGER", "DATA_ENTRY"]).optional(),
  profileImage: z.string().optional(),
});

// ── POST: Create a new user ───────────────────────────────────────────────
export async function POST(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER");
    if (auth.response) return auth.response;
    const parsed = await parseJson(req, RegisterSchema);
    if (parsed.response) return parsed.response;

    const { email, name, password, role, profileImage } = parsed.data;

    // Check for duplicate email
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ ok: false, message: "Email already in use" }, { status: 409 });
    }

    // Role assignment: only ADMIN can set roles other than DATA_ENTRY
    const finalRole: "ADMIN" | "MANAGER" | "DATA_ENTRY" =
      auth.session.user.role === "ADMIN" ? (role ?? "MANAGER") : "MANAGER";

    const hashed = await hashPassword(password);

    const newUser = await prisma.user.create({
      data: {
        email,
        name,
        password: hashed,
        role: finalRole,
        profileImage: profileImage ?? "",
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        profileImage: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ ok: true, user: newUser }, { status: 201 });
  } catch (error: unknown) {
    return handleApiError(error, "[register] error:");
  }
}

// ── GET: List users with pagination + search ─────────────────────────────
export async function GET(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "DATA_ENTRY");
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
    const limit = Math.min(Math.max(1, Number(url.searchParams.get("limit") ?? 10)), 100);
    const search = url.searchParams.get("search") ?? "";
    const role = url.searchParams.get("role"); // optional role filter

    const where: any = { deletedAt: null };

    if (search) {
      where.OR = [
        { email: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
      ];
    }

    if (role && role !== "ALL") {
      where.role = role;
    }

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          profileImage: true,
          createdAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    return NextResponse.json(
      { ok: true, items, total, page, limit, pages: Math.ceil(total / limit) },
      { status: 200 }
    );
  } catch (error: unknown) {
    return handleApiError(error, "[users GET] error:");
  }
}
