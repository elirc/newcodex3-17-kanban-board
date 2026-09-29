import { PrismaClient } from "@prisma/client";
import { rankBetween } from "../src/boards/rank.js";

const prisma = new PrismaClient();

async function main() {
  await prisma.boardInvitation.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.cardAssignee.deleteMany();
  await prisma.card.deleteMany();
  await prisma.list.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();

  const owner = await prisma.user.create({ data: { id: "demo-user", email: "owner@example.com", name: "Owner Example" } });
  const teammate = await prisma.user.create({ data: { email: "sam@example.com", name: "Sam Teammate" } });

  const board = await prisma.board.create({
    data: {
      name: "Website Relaunch",
      members: { create: [{ userId: owner.id, role: "OWNER" }, { userId: teammate.id, role: "MEMBER" }] },
      lists: {
        create: [
          {
            title: "Backlog",
            rank: rankBetween(null, null),
            cards: { create: [{ title: "Audit current IA", labels: ["research"], rank: rankBetween(null, null), assignees: { create: [{ userId: teammate.id }] } }] }
          },
          {
            title: "In Progress",
            rank: rankBetween("U", null),
            cards: { create: [{ title: "Build design system tokens", labels: ["frontend"], rank: rankBetween(null, null), dueDate: new Date("2026-08-12T16:00:00Z") }] }
          },
          { title: "Done", rank: rankBetween("j", null) }
        ]
      }
    }
  });

  console.log({ boardId: board.id });
}

main().finally(async () => prisma.$disconnect());
