import { PrismaClient } from "@prisma/client";
import { ConflictError, NotFoundError, type SessionUser } from "@learning/shared";
import { rankBetween } from "./rank.js";

const prisma = new PrismaClient();

async function assertBoardMember(boardId: string, userId: string) {
  const member = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (!member) throw new NotFoundError("Board membership");
  return member;
}

async function logCardActivity(cardId: string, actor: SessionUser, action: string, metadata: Record<string, unknown>) {
  await prisma.activityLog.create({
    data: {
      cardId,
      actorId: actor.id,
      actorName: actor.email,
      action,
      metadata
    }
  });
}

export async function getBoard(boardId: string, actor: SessionUser) {
  await assertBoardMember(boardId, actor.id);

  return prisma.board.findUnique({
    where: { id: boardId },
    include: {
      members: { include: { user: { select: { id: true, email: true, name: true } } } },
      lists: {
        orderBy: { rank: "asc" },
        include: {
          cards: {
            orderBy: { rank: "asc" },
            include: { assignees: { include: { user: { select: { id: true, name: true } } } } }
          }
        }
      }
    }
  });
}

export async function createCard(actor: SessionUser, input: { boardId: string; listId: string; title: string; label?: string }) {
  await assertBoardMember(input.boardId, actor.id);

  const lastCard = await prisma.card.findFirst({
    where: { listId: input.listId },
    orderBy: { rank: "desc" }
  });

  const card = await prisma.card.create({
    data: {
      listId: input.listId,
      title: input.title,
      labels: input.label ? [input.label] : [],
      rank: rankBetween(lastCard?.rank, null)
    }
  });

  await logCardActivity(card.id, actor, "card.created", { title: input.title });
  return card;
}

export async function moveCard(actor: SessionUser, input: { boardId: string; cardId: string; toListId: string; beforeCardId?: string; afterCardId?: string }) {
  await assertBoardMember(input.boardId, actor.id);

  return prisma.$transaction(async (tx) => {
    const [card, before, after] = await Promise.all([
      tx.card.findUnique({ where: { id: input.cardId }, include: { list: true } }),
      input.beforeCardId ? tx.card.findUnique({ where: { id: input.beforeCardId } }) : null,
      input.afterCardId ? tx.card.findUnique({ where: { id: input.afterCardId } }) : null
    ]);

    if (!card) throw new NotFoundError("Card");
    if (before && before.listId !== input.toListId) throw new ConflictError("beforeCardId is not in target list");
    if (after && after.listId !== input.toListId) throw new ConflictError("afterCardId is not in target list");

    const moved = await tx.card.update({
      where: { id: input.cardId },
      data: {
        listId: input.toListId,
        rank: rankBetween(after?.rank, before?.rank)
      }
    });

    await tx.activityLog.create({
      data: {
        cardId: input.cardId,
        actorId: actor.id,
        actorName: actor.email,
        action: "card.moved",
        metadata: { fromListId: card.listId, toListId: input.toListId, rank: moved.rank }
      }
    });

    return moved;
  });
}

export async function updateCardMetadata(actor: SessionUser, input: { boardId: string; cardId: string; assigneeIds?: string[]; labels?: string[]; dueDate?: Date | null }) {
  await assertBoardMember(input.boardId, actor.id);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.card.update({
      where: { id: input.cardId },
      data: {
        labels: input.labels,
        dueDate: input.dueDate,
        assignees: input.assigneeIds
          ? {
              deleteMany: {},
              create: input.assigneeIds.map((userId) => ({ userId }))
            }
          : undefined
      }
    });

    await tx.activityLog.create({
      data: {
        cardId: input.cardId,
        actorId: actor.id,
        actorName: actor.email,
        action: "card.updated",
        metadata: { labels: input.labels, dueDate: input.dueDate, assigneeIds: input.assigneeIds }
      }
    });

    return updated;
  });
}
