import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { createCard, getBoard, moveCard, updateCardMetadata } from "./service.js";

const router = Router();

const createCardSchema = z.object({
  boardId: z.string(),
  listId: z.string(),
  title: z.string().min(1),
  label: z.string().optional()
});

const moveCardSchema = z.object({
  boardId: z.string(),
  cardId: z.string(),
  toListId: z.string(),
  beforeCardId: z.string().optional(),
  afterCardId: z.string().optional()
});

const updateSchema = z.object({
  boardId: z.string(),
  cardId: z.string(),
  assigneeIds: z.array(z.string()).optional(),
  labels: z.array(z.string()).optional(),
  dueDate: z.string().datetime().nullable().optional()
});

router.get("/:boardId", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ board: await getBoard(req.params.boardId, req.user!) });
}));

router.post("/cards", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = createCardSchema.parse(req.body);
  res.status(201).json({ card: await createCard(req.user!, input) });
}));

router.post("/cards/move", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = moveCardSchema.parse(req.body);
  res.json({ card: await moveCard(req.user!, input) });
}));

router.patch("/cards/metadata", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = updateSchema.parse(req.body);
  res.json({ card: await updateCardMetadata(req.user!, { ...input, dueDate: input.dueDate ? new Date(input.dueDate) : input.dueDate }) });
}));

export default router;
