import { Router } from "express";
import { dispararHandler, getStatusHandler } from "../controllers/disparo.controller.js";

const router = Router();

router.post("/disparar", dispararHandler);
router.get("/status", getStatusHandler);

export default router;
