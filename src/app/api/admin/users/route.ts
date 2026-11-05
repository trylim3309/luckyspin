import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { broadcast, REALTIME_EVENTS } from "@/lib/realtime";

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const search = searchParams.get("search") || "";
    const id = searchParams.get("id");
    const telegram = searchParams.get("telegram") === "true";
    const team = searchParams.get("team");
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const offset = (page - 1) * limit;

    // If fetching single user by ID
    if (id) {
      const user = await prisma.user.findUnique({
        where: { id },
        include: { spinCondition: true, promotion: { select: { id: true, title: true, slug: true, gameType: true, spinConditionId: true } } },
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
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

    // Game-account filter: "none" = classic accounts, promotion id = bound accounts
    const promotionFilter = searchParams.get("promotion");
    if (promotionFilter === "none") {
      where.promotionId = null;
    } else if (promotionFilter) {
      where.promotionId = promotionFilter;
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
        include: {
          spinCondition: true,
          promotion: { select: { id: true, title: true, slug: true, gameType: true } },
        },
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
    const body = await req.json();

    if (!body.username || !body.password || !body.firstName) {
      return NextResponse.json(
        { error: "Username, password, and first name are required" },
        { status: 400 }
      );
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

    // Game-bound account: promotion determines the team it belongs to
    let promotionId: string | null = null;
    let promotionTeam: string | null = null;
    if (body.promotionId) {
      const promotion = await prisma.promotion.findUnique({
        where: { id: body.promotionId },
        select: { id: true, gameType: true, team: true },
      });
      if (!promotion || !promotion.gameType) {
        return NextResponse.json({ error: "Selected promotion is not a game" }, { status: 400 });
      }
      promotionId = promotion.id;
      promotionTeam = promotion.team;
    }

    const user = await prisma.user.create({
      data: {
        username: body.username,
        passwordHash,
        firstName: body.firstName,
        lastName: body.lastName || null,
        phone: body.phone || null,
        email: body.email || null,
        balance: body.balance ?? 0,
        promotionId,
        // Game-bound accounts inherit the promotion's team; classic accounts take the chosen team
        ...(promotionTeam
          ? { team: promotionTeam }
          : { team: body.team || "KING88" }),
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
    const body = await req.json();

    if (!body.id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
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

    // Game binding changes: allowed on update (binding/unbinding to a promotion)
    if (body.promotionId !== undefined) {
      if (!body.promotionId) {
        updateData.promotionId = null;
      } else {
        const promotion = await prisma.promotion.findUnique({
          where: { id: body.promotionId },
          select: { id: true, gameType: true, team: true },
        });
        if (!promotion || !promotion.gameType) {
          return NextResponse.json({ error: "Selected promotion is not a game" }, { status: 400 });
        }
        updateData.promotionId = promotion.id;
        updateData.team = promotion.team;
      }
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
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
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