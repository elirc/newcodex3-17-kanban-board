import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import boardRoutes from "./boards/routes.js";
import invitationRoutes from "./invitations/routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json());

app.use((req, _res, next) => {
  req.user = { id: req.header("x-user-id") ?? "demo-user", email: req.header("x-user-email") ?? "owner@example.com", roles: ["member"] };
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "kanban-board" }));
app.use("/api/boards", boardRoutes);
app.use("/api/invitations", invitationRoutes);
app.use(errorHandler);

app.listen(process.env.PORT ?? 4017, () => {
  console.log("Kanban board API listening");
});
