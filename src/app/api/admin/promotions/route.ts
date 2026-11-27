import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isReservedSlug } from "@/lib/reserved-slugs";

function getAdminFromSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;

  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (id) {
      const promotion = await prisma.promotion.findUnique({
        where: { id },
        include: {
          _count: { select: { prizes: true, spinResults: true } },
        },
      });
      return NextResponse.json({ promotions: promotion ? [promotion] : [] });
    }

    // The list must not ship multi-MB base64 images: promotions carry up to
    // ~3 MB of base64 each, which made this 9-row list an ~9 MB download.
    // Images are served through /api/admin/promotions/image?id= (ETag+304) and
    // the edit dialog fetches the full row by id before saving.
    const promotions = await prisma.promotion.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        remarks: true,
        type: true,
        discount: true,
        gameType: true,
        slug: true,
        spinConditionId: true,
        team: true,
        startDate: true,
        endDate: true,
        isActive: true,
        isClosed: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { prizes: true, spinResults: true } },
      },
    });

    // Tiny probe query so the UI knows which rows have images without
    // transferring any image bytes.
    const imagePresence = await prisma.$queryRaw<{ id: string; hasImage: boolean }[]>`
      SELECT id, ("imageUrl" IS NOT NULL AND length("imageUrl") > 0) AS "hasImage" FROM "Promotion"`;
    const hasImageMap = new Map(imagePresence.map(r => [r.id, r.hasImage]));
    const promotionsWithFlags = promotions.map(p => ({ ...p, hasImage: hasImageMap.get(p.id) ?? false }));

    return NextResponse.json({ promotions: promotionsWithFlags });
  } catch (error) {
    console.error("Promotions GET error:", error);
    return NextResponse.json({ error: "Failed to fetch promotions" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (!body.title || !body.startDate || !body.endDate) {
      return NextResponse.json({ error: "Title, start date, and end date are required" }, { status: 400 });
    }

    if (body.gameType && body.slug && isReservedSlug(body.slug)) {
      return NextResponse.json({ error: "That URL is reserved by the app — pick a different name" }, { status: 400 });
    }

    const promotion = await prisma.promotion.create({
      data: {
        title: body.title,
        description: body.description || null,
        remarks: body.remarks || null,
        imageUrl: body.imageUrl || null,
        type: body.type || "DISCOUNT",
        discount: body.discount ?? 0,
        gameType: body.gameType || null,
        slug: body.gameType ? await uniqueSlug(body.slug || body.title) : null,
        spinConditionId: body.spinConditionId || null,
        team: body.team || "KING88",
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        isActive: body.isActive ?? true,
        isClosed: body.isClosed ?? false,
      },
    });

    // Auto-create the game's dedicated spin conditions (per-game, not shared)
    if (promotion.gameType) {
      const template = await prisma.spinCondition.findFirst({
        where: { isActive: true, promotionId: null },
        orderBy: { createdAt: "desc" },
      });
      const condition = await prisma.spinCondition.create({
        data: {
          name: `${body.title} rules`,
          spinType: template?.spinType ?? "FIXED",
          maxSpins: template?.spinType === "FIXED" ? (template?.maxSpins || 10) : 0,
          maxSpinsPerDay: template?.spinType === "DAILY" ? (template?.maxSpinsPerDay ?? 10) : 0,
          minBalanceRequired: template?.minBalanceRequired ?? 0,
          zeroBalanceCanSpin: template?.zeroBalanceCanSpin ?? true,
          freeSpinEnabled: template?.freeSpinEnabled ?? true,
          winCooldownMinutes: template?.winCooldownMinutes ?? 0,
          isActive: true,
          promotionId: promotion.id,
        },
      });
      await prisma.promotion.update({
        where: { id: promotion.id },
        data: { spinConditionId: condition.id },
      });
    }

    return NextResponse.json({ promotion });
  } catch (error) {
    console.error("Promotions POST error:", error);
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ error: "Failed to create promotion" }, { status: 500 });
  }
}

// Player-facing URL identifiers must be unique and URL-safe
function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function uniqueSlug(raw: string): Promise<string> {
  const base = normalizeSlug(raw) || "game";
  let slug = base;
  for (let i = 0; i < 10; i++) {
    const clash = await prisma.promotion.findUnique({ where: { slug }, select: { id: true } });
    if (!clash) return slug;
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function PUT(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (!body.id) {
      return NextResponse.json({ error: "Promotion ID required" }, { status: 400 });
    }

    // Partial-friendly update: only provided fields change (the Conditions
    // page PATCHes just spinConditionId from the game tabs)
    const updateData: Record<string, unknown> = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.remarks !== undefined) updateData.remarks = body.remarks;
    if (body.imageUrl !== undefined) updateData.imageUrl = body.imageUrl;
    if (body.type !== undefined) updateData.type = body.type;
    if (body.discount !== undefined) updateData.discount = body.discount;
    if (body.gameType !== undefined) updateData.gameType = body.gameType || null;
    if (body.gameType && body.slug) {
      // Game URL change: normalize, refuse app-reserved names, and refuse
      // slugs already owned by another promotion (clean 400, not a raw
      // Prisma unique-constraint 500)
      const slug = normalizeSlug(body.slug);
      if (!slug) updateData.slug = undefined;
      else if (isReservedSlug(slug)) {
        return NextResponse.json({ error: "That URL is reserved by the app — pick a different name" }, { status: 400 });
      } else {
        const clash = await prisma.promotion.findUnique({ where: { slug }, select: { id: true, title: true } });
        if (clash && clash.id !== body.id) {
          return NextResponse.json({ error: `/${slug} is already used by "${clash.title}" — pick a different URL` }, { status: 400 });
        }
        updateData.slug = slug;
      }
    }
    if (body.spinConditionId !== undefined) updateData.spinConditionId = body.spinConditionId || null;
    if (body.team !== undefined) updateData.team = body.team;
    if (body.startDate) updateData.startDate = new Date(body.startDate);
    if (body.endDate) updateData.endDate = new Date(body.endDate);
    if (body.isActive !== undefined) updateData.isActive = body.isActive;
    if (body.isClosed !== undefined) updateData.isClosed = body.isClosed;

    const promotion = await prisma.promotion.update({
      where: { id: body.id },
      data: updateData,
    });

    return NextResponse.json({ promotion });
  } catch (error) {
    console.error("Promotions PUT error:", error);
    return NextResponse.json({ error: "Failed to update promotion" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Promotion ID required" }, { status: 400 });
    }

    const spinResults = await prisma.spinResult.count({ where: { promotionId: id } });
    if (spinResults > 0) {
      return NextResponse.json(
        { error: `Cannot delete: this promotion already has ${spinResults} spin record(s). Close it instead.` },
        { status: 400 }
      );
    }

    // Detach prizes so they return to the unassigned pool
    await prisma.prize.updateMany({ where: { promotionId: id }, data: { promotionId: null } });

    // Remove the game's owned rules rows (they belong to this game only)
    await prisma.spinCondition.deleteMany({ where: { promotionId: id } });

    await prisma.promotion.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Promotions DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete promotion" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (!body.id) {
      return NextResponse.json({ error: "Promotion ID required" }, { status: 400 });
    }

    // Toggle active status or close promotion
    const updateData: Record<string, boolean> = {};
    if (typeof body.isActive === "boolean") {
      updateData.isActive = body.isActive;
    }
    if (typeof body.isClosed === "boolean") {
      updateData.isClosed = body.isClosed;
    }

    const promotion = await prisma.promotion.update({
      where: { id: body.id },
      data: updateData,
    });

    return NextResponse.json({ promotion });
  } catch (error) {
    console.error("Promotions PATCH error:", error);
    return NextResponse.json({ error: "Failed to update promotion" }, { status: 500 });
  }
}
