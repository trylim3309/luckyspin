import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

async function readAdminSession(req: NextRequest): Promise<{ ok: boolean; status?: number; error?: string; data?: any }> {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return { ok: false, status: 401, error: "Unauthorized" };
  try {
    const cookie = JSON.parse(Buffer.from(adminSession.value, "base64").toString());
    if (cookie.type !== "admin") return { ok: false, status: 403, error: "Forbidden" };
    // Permissions/role/teams come from the DB row, not the login-time cookie:
    // permission edits must apply without re-login.
    const dbUser = await prisma.adminUser.findUnique({
      where: { id: cookie.id },
      select: { id: true, name: true, role: true, permissions: true, teams: true, isActive: true },
    });
    if (!dbUser) return { ok: false, status: 403, error: "Account not found" };
    if (dbUser.isActive === false) return { ok: false, status: 403, error: "Account is inactive" };
    return {
      ok: true,
      data: {
        id: dbUser.id,
        name: cookie.name || dbUser.name,
        role: dbUser.role,
        permissions: dbUser.permissions || [],
        teams: dbUser.teams || ["KING88"],
      },
    };
  } catch {
    return { ok: false, status: 401, error: "Invalid session" };
  }
}

// Access rule mirrors the sidebar: SUPER_ADMIN, or accounts with no permission
// restrictions, can manage everything; other roles need the "settings" permission.
function canManageAccounts(session: { role?: string; permissions?: string[] }): boolean {
  if (session.role === "SUPER_ADMIN" || !session.permissions || session.permissions.length === 0) {
    return true;
  }
  return session.permissions.includes("setting") || session.permissions.includes("settings");
}

const GET_SELECT = {
  select: {
    id: true,
    name: true,
    fullName: true,
    username: true,
    email: true,
    role: true,
    permissions: true,
    teams: true,
    isActive: true,
    createdAt: true,
    photoUrl: true,
  },
} as const;

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const search = searchParams.get("search") || "";
    const id = searchParams.get("id");
    const team = searchParams.get("team");

    // Session + team restriction: non-privileged roles only see accounts
    // sharing at least one of their teams (agents / team leaders / viewers).
    // Live account fields from the DB row (the cookie is login-time frozen).
    const session = await readAdminSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    const canManage = canManageAccounts(session.data as { role?: string; permissions?: string[] });
    const isPrivileged = ["ADMIN", "SUPER_ADMIN", "MANAGER"].includes(session.data.role || "");
    const sessionTeams: string[] = session.data.teams || ["KING88"];
    const restrictedWhere = isPrivileged
      ? null
      : { teams: { hasSome: sessionTeams && sessionTeams.length > 0 ? sessionTeams : ["KING88"] } };

    if (id) {
      // Viewing a profile: managers/privileged see all; restricted roles see
      // their own profile or accounts sharing a team (read-only).
      const isSelf = session.data?.id === id;
      if (canManage) {
        const user = await prisma.adminUser.findUnique({ where: { id }, ...GET_SELECT });
        if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
        return NextResponse.json({ user: { ...user, isActive: user.isActive ?? true } });
      }
      const where: any = { id, ...(restrictedWhere || {}) };
      const user = await prisma.adminUser.findMany({ where, ...GET_SELECT });
      if (user.length === 0 && !isSelf) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (isSelf && user.length === 0) {
        const self = await prisma.adminUser.findUnique({ where: { id }, ...GET_SELECT });
        if (self) return NextResponse.json({ user: { ...self, isActive: self.isActive ?? true } });
      }
      return NextResponse.json({ user: { ...user[0], isActive: user[0].isActive ?? true } });
    }
    // The list stays manage-only: restricted roles browse via the sidebar's
    // Accounts entry (/admin/users), not this admin list.
    if (!canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const where: any = search
      ? {
          name: { contains: search },
        }
      : {};

    if (restrictedWhere) {
      const teamCond = restrictedWhere.teams;
      const cond = { teams: JSON.parse(JSON.stringify(teamCond)) } as any;
      where.AND = [cond];
    }

    if (team && team !== "all") {
      where.teams = { has: team };
    }

    // Filter by isActive status
    if (searchParams.get("isActive") === "true") {
      where.isActive = true;
    } else if (searchParams.get("isActive") === "false") {
      where.isActive = false;
    }

    const [users, total] = await Promise.all([
      prisma.adminUser.findMany({
        where,
        ...GET_SELECT,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.adminUser.count({ where }),
    ]);

    // Ensure isActive defaults to true for users without this field (existing users)
    const usersWithDefaults = users.map(u => ({
      ...u,
      isActive: u.isActive ?? true,
    }));

    return NextResponse.json({ users: usersWithDefaults, total, limit, offset });
  } catch (error) {
    console.error("Admin users GET error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const session = await readAdminSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManageAccounts(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!body.name || !body.password) {
      return NextResponse.json(
        { error: "Name and password are required" },
        { status: 400 }
      );
    }

    const existingUser = await prisma.adminUser.findFirst({
      where: { username: body.name.toLowerCase().replace(/\s+/g, "") },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Username already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(body.password, 10);

    const user = await prisma.adminUser.create({
      data: {
        name: body.name,
        fullName: body.fullName || null,
        username: body.name.toLowerCase().replace(/\s+/g, ""),
        email: body.name.toLowerCase().replace(/\s+/g, "") + "@admin.local",
        passwordHash,
        role: body.role || "ADMIN",
        permissions: body.permissions || [],
        teams: body.teams || ["KING88"],
        photoUrl: body.photoUrl || null,
        isActive: body.isActive !== undefined ? body.isActive : true,
      },
    });

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        fullName: user.fullName,
        role: user.role,
        permissions: user.permissions,
        teams: user.teams,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("Admin users POST error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Failed to create user: " + message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    console.log("PUT body:", JSON.stringify(body));
    const session = await readAdminSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    const canManage = canManageAccounts(session.data);
    const isSelfEdit = !canManage && session.data?.id === body.id;
    if (!canManage && !isSelfEdit) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!body.id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};

    if (body.name) {
      const currentUser = await prisma.adminUser.findUnique({ where: { id: body.id } });
      console.log("currentUser from DB:", currentUser?.id, "username:", currentUser?.username);
      const newUsername = body.name.toLowerCase().replace(/\s+/g, "");

      // Only check for duplicates and update username if name actually changed
      if (currentUser && currentUser.username !== newUsername) {
        const existingUser = await prisma.adminUser.findFirst({
          where: {
            username: newUsername,
            NOT: { id: body.id },
          },
        });

        if (existingUser) {
          return NextResponse.json(
            { error: "Username already exists" },
            { status: 409 }
          );
        }

        updateData.username = newUsername;
      }

      if (currentUser && currentUser.name !== body.name) {
        updateData.name = body.name;
      }
    }
    if (isSelfEdit) {
      // Self-service: only photo and password. Full name, role, teams,
      // permissions and status can never be changed by editing yourself.
      if (body.photoUrl !== undefined) updateData.photoUrl = body.photoUrl || null;
    } else {
      if (body.fullName !== undefined) updateData.fullName = body.fullName || null;
      if (body.photoUrl !== undefined) updateData.photoUrl = body.photoUrl || null;
      if (body.role) updateData.role = body.role;
      if (body.permissions) updateData.permissions = body.permissions;
      if (body.teams) updateData.teams = body.teams;
      if (typeof body.isActive === "boolean") updateData.isActive = body.isActive;
    }
    console.log("updateData before password:", JSON.stringify(updateData));

    if (body.password) {
      updateData.passwordHash = await bcrypt.hash(body.password, 12);
    }

    console.log("Attempting prisma update with data:", JSON.stringify(updateData));
    const user = await prisma.adminUser.update({
      where: { id: body.id },
      data: updateData,
    });

    console.log("PUT success, updated user:", user.id);

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        fullName: user.fullName,
        role: user.role,
        permissions: user.permissions,
        teams: user.teams,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("Admin users PUT error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Failed to update user: " + message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const session = await readAdminSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManageAccounts(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    // Check if user has customers
    const customerCount = await prisma.customer.count({ where: { agentId: id } });
    if (customerCount > 0) {
      return NextResponse.json(
        { error: `Cannot delete user with ${customerCount} customers. Reassign them first.` },
        { status: 400 }
      );
    }

    await prisma.adminUser.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin users DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}