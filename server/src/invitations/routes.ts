import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { acceptInvitation, inviteToBoard } from "./service.js";

const router = Router();

const inviteSchema = z.object({
  boardId: z.string(),
  email: z.string().email()
});

router.post("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = inviteSchema.parse(req.body);
  res.status(201).json(await inviteToBoard(req.user!, input));
}));

router.post("/:token/accept", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ invitation: await acceptInvitation(req.params.token, req.user!) });
}));

export default router;
