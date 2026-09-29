import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { ConflictError, NotFoundError, type SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function inviteToBoard(actor: SessionUser, input: { boardId: string; email: string }) {
  const member = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId: input.boardId, userId: actor.id } } });
  if (!member || member.role !== "OWNER") throw new ConflictError("Only board owners can invite members");

  const token = crypto.randomBytes(32).toString("base64url");
  const invitation = await prisma.boardInvitation.create({
    data: {
      boardId: input.boardId,
      email: input.email.toLowerCase(),
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
      createdBy: actor.id
    }
  });

  return {
    invitation,
    delivery: {
      to: input.email,
      inviteUrl: `${process.env.WEB_ORIGIN ?? "http://localhost:5173"}/invites/${token}`
    }
  };
}

export async function acceptInvitation(token: string, user: SessionUser) {
  return prisma.$transaction(async (tx) => {
    const invitation = await tx.boardInvitation.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!invitation) throw new NotFoundError("Invitation");
    if (invitation.status !== "PENDING" || invitation.expiresAt < new Date()) throw new ConflictError("Invitation is not active");
    if (invitation.email !== user.email.toLowerCase()) throw new ConflictError("Invitation was sent to a different email");

    await tx.boardMember.upsert({
      where: { boardId_userId: { boardId: invitation.boardId, userId: user.id } },
      create: { boardId: invitation.boardId, userId: user.id, role: "MEMBER" },
      update: {}
    });

    return tx.boardInvitation.update({
      where: { id: invitation.id },
      data: { status: "ACCEPTED" }
    });
  });
}
