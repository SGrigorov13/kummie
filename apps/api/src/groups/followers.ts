import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/client";
import { consents, customerLists, customers } from "../db/schema";
import type { Tx } from "../shop/basics";

type Db = Database | Tx;

/** Members who follow the group and whose latest "Comebacks и концерти" choice is on (open accounts). */
export async function followers(db: Db, groupId: string) {
  const latest = db
    .selectDistinctOn([consents.customerId], { customerId: consents.customerId, granted: consents.granted })
    .from(consents)
    .where(eq(consents.kind, "notify_comebacks"))
    .orderBy(consents.customerId, desc(consents.at))
    .as("latest");
  return db
    .select({ id: customers.id, email: customers.email, name: customers.name, locale: customers.locale })
    .from(customerLists)
    .innerJoin(customers, eq(customers.id, customerLists.customerId))
    .innerJoin(latest, eq(latest.customerId, customers.id))
    .where(
      and(
        eq(customerLists.kind, "follow"),
        eq(customerLists.itemId, groupId),
        eq(latest.granted, true),
        isNull(customers.deletedAt),
      ),
    );
}

export async function followerCount(db: Db, groupId: string) {
  return (await followers(db, groupId)).length;
}
