import { Router } from "express";
import { db, invoicesTable, analystsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";

const router = Router();

const MAX_IMPORT_ROWS = 5000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanStr(v: unknown, maxLen: number): string {
  return String(v ?? "").replace(/[\0]/g, "").trim().slice(0, maxLen);
}

router.post("/import-ar", async (req, res) => {
  const rows = (req.body as { rows?: unknown })?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: "rows array is required" });
    return;
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    res.status(400).json({ error: `Maximum ${MAX_IMPORT_ROWS} rows per import` });
    return;
  }

  try {
    const existingAnalysts = await db.select().from(analystsTable);
    const analystByName = new Map(
      existingAnalysts.map((a) => [a.name.toLowerCase(), a.id]),
    );

    let analystsCreated = 0;
    let invoicesUpserted = 0;
    const todayIso = new Date().toISOString().slice(0, 10);

    for (const raw of rows) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;

      const invoiceNumber = cleanStr(r.invoiceNumber, 100);
      const customerId = cleanStr(r.customerId, 100);
      const customerName = cleanStr(r.customerName, 200);
      if (!invoiceNumber || !customerId || !customerName) continue;

      const invoiceDate = cleanStr(r.invoiceDate, 10);
      const dueDate = cleanStr(r.dueDate, 10);
      const validIssueDate = ISO_DATE_RE.test(invoiceDate) ? invoiceDate : todayIso;
      const validDueDate = ISO_DATE_RE.test(dueDate) ? dueDate : todayIso;

      const amountNum = Number(r.amountUsd);
      const amount = Number.isFinite(amountNum) && amountNum >= 0 ? amountNum.toFixed(2) : "0.00";
      const currency = cleanStr(r.currency, 10) || "USD";
      const notes = cleanStr(r.comments, 2000) || null;

      let analystId: number | null = null;
      const collectorName = cleanStr(r.collector, 120);
      if (collectorName) {
        const key = collectorName.toLowerCase();
        if (analystByName.has(key)) {
          analystId = analystByName.get(key) ?? null;
        } else {
          const emailSlug = collectorName.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "collector";
          const [created] = await db
            .insert(analystsTable)
            .values({ name: collectorName, email: `${emailSlug}@collections.local` })
            .onConflictDoNothing()
            .returning();
          if (created) {
            analystByName.set(key, created.id);
            analystId = created.id;
            analystsCreated++;
          }
        }
      }

      const existing = await db
        .select({ id: invoicesTable.id })
        .from(invoicesTable)
        .where(eq(invoicesTable.id, invoiceNumber));

      if (existing.length > 0) {
        await db
          .update(invoicesTable)
          .set({
            customerId,
            customerName,
            amount,
            currency,
            issueDate: validIssueDate,
            dueDate: validDueDate,
            analystId,
            notes,
            updatedAt: new Date(),
          })
          .where(eq(invoicesTable.id, invoiceNumber));
      } else {
        await db.insert(invoicesTable).values({
          id: invoiceNumber,
          invoiceNumber,
          customerId,
          customerName,
          amount,
          currency,
          issueDate: validIssueDate,
          dueDate: validDueDate,
          analystId,
          notes,
        });
      }
      invoicesUpserted++;
    }

    res.json({ invoices: invoicesUpserted, analysts: analystsCreated });
  } catch (err) {
    logger.error({ err }, "AR import failed");
    res.status(500).json({ error: "Import failed" });
  }
});

export default router;
