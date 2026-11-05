import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { broadcast, REALTIME_EVENTS } from "@/lib/realtime";

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;

  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Roles that see and manage player accounts across ALL teams.
// Agents and team leaders are scoped to their own teams[] list.
const GLOBAL_TEAM_ROLES = ["SUPER_ADMIN", "ADMIN", "MANAGER"];

type AdminSession = {
  id: string;
  role: string;
  teams?: string[];
};

function getScopedTeams(session: AdminSession): string[] | "all" {
  if (GLOBAL_TEAM_ROLES.includes(session.role)) return "all";
  const teams = (session.teams || []).filter(Boolean);
  return teams.length > 0 ? teams : [];
}

function teamIsAllowed(session: AdminSession, team: string): boolean {
  const scoped = getScopedTeams(session);
  return scoped === "all" ? true : scoped.includes(team);
}

export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const search = searchParams.get("search") || "";
    const id = searchParams.get("id");
    const telegram = searchParams.get("telegram") === "true";
    const team = searchParams.get("team");
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const offset = (page - 1) * limit;

    // If fetching single user by ID (team-scoped)
    if (id) {
      const user = await prisma.user.findUnique({
        where: { id },
        include: { spinCondition: true },
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      // Agents/leaders can only read accounts of their own teams
      if (!teamIsAllowed(session, user.team)) {
        return NextResponse.json({ error: "This account belongs to another team" }, { status: 403 });
      }
      const activeCondition = await prisma.spinCondition.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({
        user: {
          ...user,
          spinType: user.spinCondition?.spinType || activeCondition?.spinType || "FIXED",
        }
      });
    }

    // Build where clause
    const where: Prisma.UserWhereInput = {};

    // Add team filter
    if (team && ["KING88", "SKY24", "B88"].includes(team)) {
      where.team = team as "KING88" | "SKY24" | "B88";
    }

    // Team separation for agents/leaders: restrict to their own teams[] list,
    // regardless of any requested team filter
    const scoped = getScopedTeams(session);
    if (scoped === "all") {
      // see everything
    } else if (scoped.length === 0) {
      return NextResponse.json({ users: [], total: 0, limit, offset });
    } else {
      where.team = { in: scoped as ("KING88" | "SKY24" | "B88")[] };
    }


    // Add search filter
    if (search) {
      where.OR = [
        { username: { contains: search, mode: "insensitive" } },
        { firstName: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ];
    }

    // Add telegram filter - users with any Telegram data (chatId OR username)
    if (telegram) {
      where.OR = [
        { telegramChatId: { not: null } },
        { telegramUsername: { not: null } },
      ];
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Fetch active condition, today's daily spins, and per-user lifetime spin
    // counts — all in parallel. Lifetime counts use an aggregation (one row per
    // user) instead of shipping every spin result that has ever existed.
    const [users, total, dailySpins, spinCountsByUser, activeCondition] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: { spinCondition: true },
      }),
      prisma.user.count({ where }),
      prisma.dailySpinCount.findMany({
        where: { date: today },
      }),
      prisma.spinResult.groupBy({
        by: ["userId"],
        _count: { userId: true },
      }),
      prisma.spinCondition.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const dailySpinMap = new Map(dailySpins.map(ds => [ds.userId, ds.spinCount]));

    // Lifetime spins per user (one aggregated row per user)
    const lifetimeSpinMap = new Map<string, number>();
    for (const row of spinCountsByUser) {
      lifetimeSpinMap.set(row.userId, row._count.userId);
    }

    const usersWithSpinsLeft = users.map(user => {
      const dailyUsed = dailySpinMap.get(user.id) || 0;
      const lifetimeUsed = lifetimeSpinMap.get(user.id) || 0;
      let spinsLeft: number;

      if (!activeCondition || activeCondition.spinType === "FIXED") {
        // FIXED: spinsLeft = totalSpins (what admin deposited)
        spinsLeft = user.totalSpins;
      } else {
        // DAILY: maxSpinsPerDay resets each day, doesn't use user.totalSpins
        spinsLeft = Math.max(0, activeCondition.maxSpinsPerDay - dailyUsed);
      }

      return {
        ...user,
        spinsLeft,
        spinType: user.spinCondition?.spinType || activeCondition?.spinType || "FIXED",
        dailyUsed,
        lifetimeUsed,
      };
    });

    return NextResponse.json({ users: usersWithSpinsLeft, total, limit, offset });
  } catch (error) {
    console.error("Users GET error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (!body.username || !body.password || !body.firstName) {
      return NextResponse.json(
        { error: "Username, password, and first name are required" },
        { status: 400 }
      );
    }

    // Team separation: agents/leaders can only create accounts in their teams
    const createTeam = body.team || "KING88";
    if (!teamIsAllowed(session, createTeam)) {
      return NextResponse.json({ error: "You can only create accounts for your own teams" }, { status: 403 });
    }

    // Check if username already exists
    const existingUser = await prisma.user.findUnique({
      where: { username: body.username },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Username already exists" },
        { status: 409 }
      );
    }

    // Check phone uniqueness if provided
    if (body.phone) {
      const existingPhone = await prisma.user.findUnique({
        where: { phone: body.phone },
      });
      if (existingPhone) {
        return NextResponse.json(
          { error: "Phone number already exists" },
          { status: 409 }
        );
      }
    }

    // Hash password
    const passwordHash = await bcrypt.hash(body.password, 10);

    const user = await prisma.user.create({
      data: {
        username: body.username,
        passwordHash,
        firstName: body.firstName,
        lastName: body.lastName || null,
        phone: body.phone || null,
        email: body.email || null,
        balance: body.balance ?? 0,
        team: createTeam,
      },
    });

    broadcast(REALTIME_EVENTS.USER_CREATED, user);
    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        email: user.email,
        balance: user.balance,
        isBlocked: user.isBlocked,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("Users POST error:", error);
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json({ error: "Username or phone already exists" }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : "Failed to create user";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (!body.id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    // Team separation: the target account must be within the admin's teams,
    // and agents/leaders cannot move an account into a foreign team
    const existing = await prisma.user.findUnique({
      where: { id: body.id },
      select: { team: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (!teamIsAllowed(session, existing.team)) {
      return NextResponse.json({ error: "This account belongs to another team" }, { status: 403 });
    }
    if (body.team && ["KING88", "SKY24", "B88"].includes(body.team)) {
      if (!teamIsAllowed(session, body.team)) {
        return NextResponse.json({ error: "You can only manage accounts for your own teams" }, { status: 403 });
      }
    }

    const updateData: Record<string, unknown> = {};

    if (body.username) updateData.username = body.username;
    if (body.firstName) updateData.firstName = body.firstName;
    if (body.lastName !== undefined) updateData.lastName = body.lastName;
    if (body.phone !== undefined) updateData.phone = body.phone;
    if (body.email !== undefined) updateData.email = body.email;
    if (typeof body.balance === "number") updateData.balance = body.balance;
    if (typeof body.isBlocked === "boolean") updateData.isBlocked = body.isBlocked;
    if (typeof body.totalSpins === "number") updateData.totalSpins = body.totalSpins;
    if (body.spinConditionId !== undefined) updateData.spinConditionId = body.spinConditionId;
    // Team migration: move the account into another team's silo
    if (body.team && ["KING88", "SKY24", "B88"].includes(body.team)) {
      updateData.team = body.team;
    }


    // If password is being updated, hash it
    if (body.password) {
      updateData.passwordHash = await bcrypt.hash(body.password, 10);
    }

    const user = await prisma.user.update({
      where: { id: body.id },
      data: updateData,
    });

    // Record deposit/withdraw transaction
    if (body.transactionType && body.transactionAmount) {
      await prisma.spinTransaction.create({
        data: {
          userId: body.id,
          type: body.transactionType,
          amount: body.transactionAmount,
          note: body.note || null,
        },
      });
    }

    broadcast(REALTIME_EVENTS.USER_UPDATED, user);

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        email: user.email,
        balance: user.balance,
        isBlocked: user.isBlocked,
        totalSpins: user.totalSpins,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("Users PUT error:", error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    // Team separation: agents/leaders can only delete accounts of their teams
    const existing = await prisma.user.findUnique({
      where: { id },
      select: { team: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (!teamIsAllowed(session, existing.team)) {
      return NextResponse.json({ error: "This account belongs to another team" }, { status: 403 });
    }

    // Delete related records first
    await prisma.spinTransaction.deleteMany({ where: { userId: id } });
    await prisma.dailySpinCount.deleteMany({ where: { userId: id } });
    await prisma.spinResult.deleteMany({ where: { userId: id } });

    // Delete the user
    await prisma.user.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Users DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}