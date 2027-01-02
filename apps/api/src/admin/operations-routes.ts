import {
  AdminDelivery,
  AdminDeliveryList,
  BatchDetail,
  BatchList,
  BatchOrdered,
  BatchCosts,
  BatchShipped,
  MarginReport,
  DamageInput,
  DeliveryFilter,
  HandOverInput,
  HandOverResult,
  IdParams,
  OfferImportInput,
  OfferImportResult,
  OperationsRun,
  OperationsSettings,
  HubAddress,
  PackInput,
  PackingSlip,
  PackQueue,
  ReceivedQtyInput,
  ScanInput,
  ReturnDecisionInput,
  ReturnList,
  ScanResult,
  ShortageList,
  Supplier,
  SupplierList,
  SupplierOfferInput,
  SupplierOfferList,
} from "@kummie/contracts";
import { and, asc, eq, inArray, notExists, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { products, supplierOffers, suppliers, variants } from "../db/schema";
import {
  batchDetail,
  cancelParcel,
  closeDueBatches,
  finishReceiving,
  handOver,
  listBatches,
  markBatchOrdered,
  markBatchShipped,
  OperationsError,
  packingSlip,
  packOrder,
  packQueue,
  parcelLabel,
  purchaseOrderFile,
  readHubAddress,
  runOperations,
  scanReceived,
  setReceivedQty,
  variantBySku,
  writeHubAddress,
  type OperationsDeps,
} from "../operations/service";
import { checkDelivery, listDeliveries } from "../operations/deliveries";
import { ACCEPTED_TYPES } from "../media/images";
import { marginCsv, marginReport, setBatchCosts } from "../reports/margin";
import { decideReturn, listReturns, markReturnReceived, refundReturn, ReturnError } from "../returns/service";
import { parseOfferCsv } from "../operations/offers-import";
import {
  damagePhoto,
  listShortages,
  markArrived,
  markClaimSent,
  MAX_DAMAGE_PHOTO_BYTES,
  recordDamage,
  refundShortage,
  saveDamagePhoto,
} from "../operations/shortages";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({ error: z.string(), message: z.string() });
const SupplierParams = z.object({ id: z.string().min(1).max(40) });
const HTTP: Record<OperationsError["code"], 404 | 409 | 422 | 502> = {
  not_found: 404,
  not_allowed: 409,
  mismatch: 422,
  no_carrier: 409,
  no_hub: 409,
  refund_failed: 502,
};
const PHOTO_TYPES = [...ACCEPTED_TYPES];

/**
 * M2 operations in the admin (docs/specs/M2-operations.md): suppliers and the hub address (admin);
 * offers (admin and content, D-063); batches (admin); receiving, packing and hand-over (admin, hub).
 */
export function operationsRoutes(deps: AdminDeps & { operations: OperationsDeps }): FastifyPluginAsyncZod {
  const { db, operations, shop } = deps;
  const onlyAdmin = requireStaff(db, ["admin"]);
  const hubStaff = requireStaff(db, ["admin", "hub"]);
  /** Those who enter products also enter the supplier offers (D-063, B3). */
  const offerStaff = requireStaff(db, ["admin", "content"]);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    // Damage photos arrive as raw image bytes (like product photos), parsed only in this plugin.
    app.addContentTypeParser(
      PHOTO_TYPES,
      { parseAs: "buffer", bodyLimit: MAX_DAMAGE_PHOTO_BYTES },
      (_r, body, done) => done(null, body),
    );
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof ReturnError)
        return reply
          .code(error.code === "not_found" ? 404 : error.code === "refund_failed" ? 502 : 409)
          .send({ error: error.code, message: error.message });
      if (error instanceof OperationsError)
        return reply.code(HTTP[error.code]).send({ error: error.code, message: error.message });
      throw error;
    });

    // ---------- Suppliers, offers, hub address (admin) ----------

    app.get(
      "/admin-api/suppliers",
      { preHandler: offerStaff, schema: { response: { 200: SupplierList } } },
      async () => ({ items: await db.select().from(suppliers).orderBy(asc(suppliers.name)) }),
    );

    app.put(
      "/admin-api/suppliers/:id",
      {
        preHandler: onlyAdmin,
        schema: { params: SupplierParams, body: Supplier, response: { 200: Supplier, 422: ApiError } },
      },
      async (request, reply) => {
        if (request.body.id !== request.params.id)
          return reply.code(422).send({ error: "id_mismatch", message: "The id cannot change" });
        const values = {
          ...request.body,
          closeWeekdays: [...new Set(request.body.closeWeekdays)].toSorted(),
        };
        await db
          .insert(suppliers)
          .values(values)
          .onConflictDoUpdate({ target: suppliers.id, set: { ...values, updatedAt: new Date() } });
        await audit(db, staffId(request), "supplier.saved", "supplier", request.params.id);
        const [saved] = await db.select().from(suppliers).where(eq(suppliers.id, request.params.id));
        return saved as Supplier;
      },
    );

    const offersOf = async (supplierId: string) => {
      const items = await db
        .select({
          id: supplierOffers.id,
          supplierId: supplierOffers.supplierId,
          sku: variants.sku,
          title: products.title,
          version: variants.version,
          supplierSku: supplierOffers.supplierSku,
          unitCostCents: supplierOffers.unitCostCents,
          priceCents: variants.priceCents,
          active: supplierOffers.active,
        })
        .from(supplierOffers)
        .innerJoin(variants, eq(variants.id, supplierOffers.variantId))
        .innerJoin(products, eq(products.id, variants.productId))
        .where(eq(supplierOffers.supplierId, supplierId))
        .orderBy(asc(products.title), asc(variants.position));
      const withoutOffer = await db
        .select({ sku: variants.sku, title: products.title, version: variants.version })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .where(
          and(
            eq(variants.active, true),
            eq(products.status, "published"),
            notExists(
              db
                .select({ one: sql`1` })
                .from(supplierOffers)
                .where(and(eq(supplierOffers.variantId, variants.id), eq(supplierOffers.active, true))),
            ),
          ),
        )
        .orderBy(asc(products.title))
        .limit(200);
      return { items, withoutOffer };
    };

    app.get(
      "/admin-api/suppliers/:id/offers",
      { preHandler: offerStaff, schema: { params: SupplierParams, response: { 200: SupplierOfferList } } },
      async (request) => offersOf(request.params.id),
    );

    app.put(
      "/admin-api/suppliers/:id/offers",
      {
        preHandler: offerStaff,
        schema: {
          params: SupplierParams,
          body: SupplierOfferInput,
          response: { 200: SupplierOfferList, 404: ApiError },
        },
      },
      async (request, reply) => {
        const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, request.params.id));
        if (!supplier) return reply.code(404).send({ error: "not_found", message: "No such supplier" });
        const variant = await variantBySku(db, request.body.sku);
        if (!variant)
          return reply.code(404).send({ error: "unknown_sku", message: "No product with this SKU" });
        const values = {
          variantId: variant.id,
          supplierId: supplier.id,
          supplierSku: request.body.supplierSku.toUpperCase(),
          unitCostCents: request.body.unitCostCents,
          active: request.body.active,
        };
        await db
          .insert(supplierOffers)
          .values(values)
          .onConflictDoUpdate({
            target: [supplierOffers.variantId, supplierOffers.supplierId],
            set: { ...values, updatedAt: new Date() },
          });
        await audit(db, staffId(request), "supplier.offer_saved", "supplier", supplier.id, {
          sku: request.body.sku,
        });
        return offersOf(supplier.id);
      },
    );

    app.post(
      "/admin-api/suppliers/:id/offers/import",
      {
        preHandler: offerStaff,
        schema: {
          params: SupplierParams,
          body: OfferImportInput,
          response: { 200: OfferImportResult, 404: ApiError },
        },
      },
      async (request, reply) => {
        const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, request.params.id));
        if (!supplier) return reply.code(404).send({ error: "not_found", message: "No such supplier" });
        const { rows, issues } = parseOfferCsv(request.body.csv);
        const known = rows.length
          ? await db
              .select({ id: variants.id, sku: variants.sku })
              .from(variants)
              .where(
                inArray(
                  sql`upper(${variants.sku})`,
                  rows.map((r) => r.sku),
                ),
              )
          : [];
        const bySku = new Map(known.map((v) => [v.sku.toUpperCase(), v.id]));
        let saved = 0;
        await db.transaction(async (tx) => {
          for (const row of rows) {
            const variantId = bySku.get(row.sku);
            if (!variantId) {
              issues.push({ row: row.row, message: `${row.sku}: no product with this SKU` });
              continue;
            }
            const values = {
              variantId,
              supplierId: supplier.id,
              supplierSku: row.supplierSku,
              unitCostCents: row.unitCostCents,
              active: row.active,
            };
            await tx
              .insert(supplierOffers)
              .values(values)
              .onConflictDoUpdate({
                target: [supplierOffers.variantId, supplierOffers.supplierId],
                set: { ...values, updatedAt: new Date() },
              });
            saved += 1;
          }
        });
        await audit(db, staffId(request), "supplier.offers_imported", "supplier", supplier.id, {
          saved,
          issues: issues.length,
        });
        return {
          saved,
          issues: issues.toSorted((a, b) => a.row - b.row),
          offers: await offersOf(supplier.id),
        };
      },
    );

    app.get(
      "/admin-api/operations/settings",
      { preHandler: onlyAdmin, schema: { response: { 200: OperationsSettings } } },
      async () => ({ hub: await readHubAddress(db) }),
    );

    app.put(
      "/admin-api/operations/settings",
      { preHandler: onlyAdmin, schema: { body: HubAddress, response: { 200: OperationsSettings } } },
      async (request) => {
        await writeHubAddress(db, request.body, staffId(request));
        await audit(db, staffId(request), "operations.hub_address", "settings", "operations");
        return { hub: await readHubAddress(db) };
      },
    );

    /** Runs what the tick does (assign, close due batches, track) — handy for testing. */
    app.post(
      "/admin-api/operations/run",
      { preHandler: onlyAdmin, schema: { response: { 200: OperationsRun } } },
      async () => runOperations(operations),
    );

    // ---------- Batches ----------

    app.get(
      "/admin-api/batches",
      { preHandler: hubStaff, schema: { response: { 200: BatchList } } },
      async () => ({ items: await listBatches(db) }),
    );

    const detail = async (id: string) => {
      const found = await batchDetail(db, id);
      if (!found) throw new OperationsError("not_found", "No such batch");
      return found;
    };

    app.get(
      "/admin-api/batches/:id",
      { preHandler: hubStaff, schema: { params: IdParams, response: { 200: BatchDetail, 404: ApiError } } },
      async (request) => detail(request.params.id),
    );

    app.post(
      "/admin-api/batches/:id/close",
      {
        preHandler: onlyAdmin,
        schema: { params: IdParams, response: { 200: BatchDetail, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await detail(request.params.id);
        await closeDueBatches(operations, new Date(), request.params.id);
        await audit(db, staffId(request), "batch.closed", "batch", request.params.id);
        return detail(request.params.id);
      },
    );

    /** The purchase order of a closed batch as CSV, for staff to e-mail themselves (D-063). */
    app.get(
      "/admin-api/batches/:id/purchase-order.csv",
      { preHandler: onlyAdmin, schema: { params: IdParams } },
      async (request, reply) => {
        const file = await purchaseOrderFile(db, request.params.id);
        return reply
          .header("content-type", "text/csv; charset=utf-8")
          .header("content-disposition", `attachment; filename="${file.reference}.csv"`)
          .header("cache-control", "no-store")
          .send(file.csv);
      },
    );

    app.post(
      "/admin-api/batches/:id/ordered",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: BatchOrdered,
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await markBatchOrdered(operations, request.params.id, request.body.supplierReference || null);
        await audit(db, staffId(request), "batch.ordered", "batch", request.params.id);
        return detail(request.params.id);
      },
    );

    app.post(
      "/admin-api/batches/:id/shipped",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: BatchShipped,
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await markBatchShipped(operations, request.params.id, request.body.tracking);
        await audit(db, staffId(request), "batch.shipped", "batch", request.params.id);
        return detail(request.params.id);
      },
    );

    app.put(
      "/admin-api/batches/:id/costs",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          body: BatchCosts,
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await setBatchCosts(db, request.params.id, request.body);
        await audit(db, staffId(request), "batch.costs", "batch", request.params.id, { ...request.body });
        return detail(request.params.id);
      },
    );

    // ---------- Landed cost and margin (D-074, admin) ----------

    const MonthQuery = z.object({
      year: z.coerce.number().int().min(2024).max(2100),
      month: z.coerce.number().int().min(1).max(12),
    });

    app.get(
      "/admin-api/reports/margin",
      { preHandler: onlyAdmin, schema: { querystring: MonthQuery, response: { 200: MarginReport } } },
      async (request) => marginReport(db, request.query.year, request.query.month),
    );

    app.get(
      "/admin-api/reports/margin.csv",
      { preHandler: onlyAdmin, schema: { querystring: MonthQuery } },
      async (request, reply) => {
        const { year, month } = request.query;
        await audit(db, staffId(request), "report.margin", "report", `${year}-${month}`);
        return reply
          .header("content-type", "text/csv; charset=utf-8")
          .header("cache-control", "private, no-store")
          .header(
            "content-disposition",
            `attachment; filename="margin-${year}-${String(month).padStart(2, "0")}.csv"`,
          )
          .send(marginCsv(await marginReport(db, year, month)));
      },
    );

    // ---------- Hub: receiving ----------

    app.post(
      "/admin-api/hub/batches/:id/scan",
      {
        preHandler: hubStaff,
        schema: {
          params: IdParams,
          body: ScanInput,
          response: { 200: ScanResult, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        const outcome = await scanReceived(db, request.params.id, request.body.code);
        return {
          ok: outcome === "ok",
          problem: outcome === "ok" ? null : outcome,
          batch: await detail(request.params.id),
        };
      },
    );

    app.put(
      "/admin-api/hub/batches/:id/received",
      {
        preHandler: hubStaff,
        schema: {
          params: IdParams,
          body: ReceivedQtyInput,
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await setReceivedQty(db, request.params.id, request.body.supplierSku, request.body.receivedQty);
        return detail(request.params.id);
      },
    );

    app.post(
      "/admin-api/hub/batches/:id/done",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: BatchDetail, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await finishReceiving(operations, request.params.id);
        await audit(db, staffId(request), "batch.received", "batch", request.params.id);
        return detail(request.params.id);
      },
    );

    // ---------- Hub: damaged units and the "Липси" list (D-063 B5, D-064) ----------

    app.put(
      "/admin-api/hub/batches/:id/damage",
      {
        preHandler: hubStaff,
        schema: {
          params: IdParams,
          body: DamageInput,
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await recordDamage(db, request.params.id, request.body, staffId(request));
        await audit(db, staffId(request), "batch.damage", "batch", request.params.id, {
          supplierSku: request.body.supplierSku,
          qty: request.body.qty,
        });
        return detail(request.params.id);
      },
    );

    app.post(
      "/admin-api/hub/batches/:id/damage-photo",
      {
        preHandler: hubStaff,
        bodyLimit: MAX_DAMAGE_PHOTO_BYTES,
        schema: {
          params: IdParams,
          querystring: z.object({ sku: z.string().min(1).max(64) }),
          response: { 200: BatchDetail, 404: ApiError, 409: ApiError, 415: ApiError, 422: ApiError },
        },
      },
      async (request, reply) => {
        if (!Buffer.isBuffer(request.body))
          return reply
            .code(415)
            .send({ error: "unsupported_media_type", message: "Send a JPEG, PNG or WebP photo" });
        await saveDamagePhoto(db, request.params.id, request.query.sku, new Uint8Array(request.body));
        return detail(request.params.id);
      },
    );

    app.get(
      "/admin-api/hub/damage/:id/photo",
      { preHandler: hubStaff, schema: { params: IdParams } },
      async (request, reply) => {
        const photo = await damagePhoto(db, request.params.id);
        if (!photo) return reply.code(404).send({ error: "not_found", message: "No photo" });
        return reply
          .header("content-type", "image/jpeg")
          .header("cache-control", "private, no-store")
          .send(Buffer.from(photo));
      },
    );

    const shortageList = async () => ({ items: await listShortages(db) });

    app.get(
      "/admin-api/hub/shortages",
      { preHandler: hubStaff, schema: { response: { 200: ShortageList } } },
      shortageList,
    );

    app.post(
      "/admin-api/hub/shortages/:id/claim",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: ShortageList, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await markClaimSent(db, request.params.id);
        await audit(db, staffId(request), "shortage.claim_sent", "shortage", request.params.id);
        return shortageList();
      },
    );

    app.post(
      "/admin-api/hub/shortages/:id/arrived",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: ShortageList, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await markArrived(operations, request.params.id, `staff:${staffId(request) ?? "unknown"}`);
        await audit(db, staffId(request), "shortage.arrived", "shortage", request.params.id);
        return shortageList();
      },
    );

    app.post(
      "/admin-api/hub/shortages/:id/refund",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          response: { 200: ShortageList, 404: ApiError, 409: ApiError, 502: ApiError, 503: ApiError },
        },
      },
      async (request, reply) => {
        if (!shop) return reply.code(503).send({ error: "no_shop", message: "Payments are not configured" });
        await refundShortage(shop, operations, request.params.id, `staff:${staffId(request) ?? "unknown"}`);
        await audit(db, staffId(request), "shortage.refunded", "shortage", request.params.id);
        return shortageList();
      },
    );

    // ---------- Hub: withdrawals coming back (D-070) ----------

    const returnList = async () => ({ items: await listReturns(db) });

    app.get(
      "/admin-api/hub/returns",
      { preHandler: hubStaff, schema: { response: { 200: ReturnList } } },
      returnList,
    );

    app.post(
      "/admin-api/hub/returns/:id/received",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: ReturnList, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await markReturnReceived(db, request.params.id);
        await audit(db, staffId(request), "return.received", "return", request.params.id);
        return returnList();
      },
    );

    app.put(
      "/admin-api/hub/returns/:id/decision",
      {
        preHandler: hubStaff,
        schema: {
          params: IdParams,
          body: ReturnDecisionInput,
          response: { 200: ReturnList, 404: ApiError, 409: ApiError },
        },
      },
      async (request) => {
        await decideReturn(db, request.params.id, request.body);
        await audit(db, staffId(request), "return.checked", "return", request.params.id);
        return returnList();
      },
    );

    app.post(
      "/admin-api/hub/returns/:id/refund",
      {
        preHandler: onlyAdmin,
        schema: {
          params: IdParams,
          response: { 200: ReturnList, 404: ApiError, 409: ApiError, 502: ApiError, 503: ApiError },
        },
      },
      async (request, reply) => {
        if (!shop) return reply.code(503).send({ error: "no_shop", message: "Payments are not configured" });
        await refundReturn(shop, request.params.id, `staff:${staffId(request) ?? "unknown"}`);
        await audit(db, staffId(request), "return.closed", "return", request.params.id);
        return returnList();
      },
    );

    // ---------- Hub: packing and hand-over ----------

    app.get(
      "/admin-api/hub/packing",
      { preHandler: hubStaff, schema: { response: { 200: PackQueue } } },
      async () => ({ items: await packQueue(db) }),
    );

    app.post(
      "/admin-api/hub/orders/:id/pack",
      {
        preHandler: hubStaff,
        schema: {
          params: IdParams,
          body: PackInput,
          response: { 200: PackQueue, 404: ApiError, 409: ApiError, 422: ApiError },
        },
      },
      async (request) => {
        const parcel = await packOrder(operations, request.params.id, request.body);
        await audit(db, staffId(request), "order.packed", "order", request.params.id, {
          trackingNumber: parcel.trackingNumber,
        });
        return { items: await packQueue(db) };
      },
    );

    /** The A4 packing list that goes into the parcel (D-065). */
    app.get(
      "/admin-api/hub/orders/:id/packing-slip",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: PackingSlip, 404: ApiError, 409: ApiError } },
      },
      async (request) => packingSlip(operations, request.params.id),
    );

    app.post(
      "/admin-api/hub/parcels/:id/cancel",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: PackQueue, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        await cancelParcel(operations, request.params.id);
        await audit(db, staffId(request), "parcel.cancelled", "parcel", request.params.id);
        return { items: await packQueue(db) };
      },
    );

    /** The label PDF (opened in a new tab to print; the staff cookie goes along). */
    app.get(
      "/admin-api/hub/parcels/:id/label",
      { preHandler: hubStaff, schema: { params: IdParams } },
      async (request, reply) => {
        const label = await parcelLabel(db, request.params.id);
        if (!label) return reply.code(404).send({ error: "not_found", message: "No such parcel" });
        return reply
          .header("content-type", "application/pdf")
          .header("content-disposition", `inline; filename="label-${label.trackingNumber}.pdf"`)
          .header("cache-control", "no-store")
          .send(Buffer.from(label.pdf));
      },
    );

    // ---------- Доставки (D-131) ----------

    app.get(
      "/admin-api/deliveries",
      {
        preHandler: hubStaff,
        schema: {
          querystring: z.object({ show: DeliveryFilter.default("open"), q: z.string().max(80).default("") }),
          response: { 200: AdminDeliveryList },
        },
      },
      async (request) => ({ items: await listDeliveries(db, request.query) }),
    );

    app.post(
      "/admin-api/deliveries/:id/check",
      {
        preHandler: hubStaff,
        schema: { params: IdParams, response: { 200: AdminDelivery, 404: ApiError, 409: ApiError } },
      },
      async (request) => checkDelivery(operations, request.params.id),
    );

    app.post(
      "/admin-api/hub/handover",
      {
        preHandler: hubStaff,
        schema: { body: HandOverInput, response: { 200: HandOverResult, 404: ApiError, 409: ApiError } },
      },
      async (request) => {
        const result = await handOver(operations, request.body.trackingNumber);
        await audit(db, staffId(request), "parcel.handed_over", "parcel", result.trackingNumber);
        return result;
      },
    );
  };
}
