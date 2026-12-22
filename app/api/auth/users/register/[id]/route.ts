// src/app/api/admin/users/[id]/route.ts
import { NextResponse } from "next/server";
import prisma from "@/components/lib/db";
import { z } from "zod";
import { hashPassword } from "@/app/lib/auth";
import { handleApiError, parseJson, requireRole } from "@/app/api/_lib/route-utils";

const UpdateUserSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  role: z.enum(["ADMIN", "DATA_ENTRY", "MANAGER"]).optional(),
  profileImage: z.string().optional().nullable(),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .regex(/[A-Z]/, "At least one uppercase letter")
    .regex(/[a-z]/, "At least one lowercase letter")
    .regex(/[0-9]/, "At least one number")
    .regex(/[^A-Za-z0-9]/, "At least one special character")
    .optional(),
});

// ── GET: Fetch single user ────────────────────────────────────────────────
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> } ) {
  try {
    const auth = await requireRole("ADMIN", "DATA_ENTRY");
    if (auth.response) return auth.response;

    const { id } = await params;

    const user = await prisma.user.findUnique({
      where: { id, deletedAt: null },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        profileImage: true,
        createdAt: true,
        updatedAt: true,
        passwordChangedAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ ok: false, message: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, user }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "[user GET]");
  }
}

// ── PATCH: Update user ────────────────────────────────────────────────────
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> } ) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER");
    if (auth.response) return auth.response;
    const sessionRole = auth.session.user.role;

    const { id } = await params;

    if (sessionRole !== "ADMIN" && auth.session.user.id !== id) {
      return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
    }

    const parsed = await parseJson(req, UpdateUserSchema);
    if (parsed.response) return parsed.response;

    const { name, role, profileImage, password } = parsed.data;

    // Verify user exists and is not deleted
    const existing = await prisma.user.findUnique({
      where: { id, deletedAt: null },
      select: { id: true, role: true },
    });
    if (!existing) {
      return NextResponse.json({ ok: false, message: "User not found" }, { status: 404 });
    }

    // Build update payload
    const dataToUpdate: Record<string, any> = {};
    if (name !== undefined) dataToUpdate.name = name;

    // Only ADMIN can change roles
    if (role !== undefined && sessionRole === "ADMIN") {
      dataToUpdate.role = role;
    }

    // Profile image: null means remove, string means update
    if (profileImage !== undefined) {
      dataToUpdate.profileImage = profileImage ?? "";
    }

    // Password update
    if (password) {
      dataToUpdate.password = await hashPassword(password);
      dataToUpdate.passwordChangedAt = new Date();
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return NextResponse.json({ ok: false, message: "No fields to update" }, { status: 400 });
    }

    const updated = await prisma.user.update({
      where: { id },
      data: dataToUpdate,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        profileImage: true,
        updatedAt: true,
        passwordChangedAt: true,
      },
    });

    return NextResponse.json({ ok: true, user: updated }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "[user PATCH]");
  }
}

// ── DELETE: Soft-delete user ──────────────────────────────────────────────
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> } ) {
  try {
    const auth = await requireRole("ADMIN");
    if (auth.response) return auth.response;

    const { id } = await params;

    // Prevent self-deletion
    if (auth.session.user.id === id) {
      return NextResponse.json(
        { ok: false, message: "You cannot delete your own account" },
        { status: 400 }
      );
    }

    // Verify the user exists and isn't already deleted
    const existing = await prisma.user.findUnique({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ ok: false, message: "User not found" }, { status: 404 });
    }

    await prisma.user.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return NextResponse.json({ ok: true, message: "User deleted" }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "[user DELETE]");
  }
}
