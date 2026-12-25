import { getDatabase, safeJsonParse } from '@/src/db/database';
import type {
  AggregatedShoppingItemInput,
  ShoppingCategory,
  ShoppingItem,
  ShoppingItemSource,
  ShoppingList,
} from '@/src/types/models';

export const AUTO_SHOPPING_LIST_SOURCE_KEY = 'auto_active_plan';

interface ShoppingListRow {
  id: number;
  title: string;
  date_range_label: string;
  created_at: string;
  source_key: string | null;
  total_items: number;
  checked_items: number;
}

interface ShoppingItemRow {
  id: number;
  list_id: number;
  name: string;
  quantity_text: string;
  category: string;
  is_checked: number;
  is_manual: number | null;
  sources_json: string | null;
}

function normalizeItemKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function mapShoppingList(row: ShoppingListRow): ShoppingList {
  return {
    id: row.id,
    title: row.title,
    dateRangeLabel: row.date_range_label,
    createdAt: row.created_at,
    sourceKey: row.source_key ?? null,
    totalItems: row.total_items ?? 0,
    checkedItems: row.checked_items ?? 0,
  };
}

function mapShoppingItem(row: ShoppingItemRow): ShoppingItem {
  return {
    id: row.id,
    listId: row.list_id,
    name: row.name,
    quantityText: row.quantity_text,
    category: row.category as ShoppingCategory,
    isChecked: row.is_checked === 1,
    isManual: row.is_manual === 1,
    sources: safeJsonParse<ShoppingItemSource[]>(row.sources_json, []),
  };
}

export async function getShoppingLists(): Promise<ShoppingList[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ShoppingListRow>(
    `SELECT
       sl.id, sl.title, sl.date_range_label, sl.created_at, sl.source_key,
       COUNT(si.id) AS total_items,
       SUM(CASE WHEN si.is_checked = 1 THEN 1 ELSE 0 END) AS checked_items
     FROM shopping_lists sl
     LEFT JOIN shopping_items si ON si.list_id = sl.id
     GROUP BY sl.id
     ORDER BY CASE WHEN sl.source_key = '${AUTO_SHOPPING_LIST_SOURCE_KEY}' THEN 0 ELSE 1 END ASC,
              sl.created_at DESC, sl.id DESC;`
  );
  return rows.map(mapShoppingList);
}

export async function getShoppingItems(listId: number): Promise<ShoppingItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ShoppingItemRow>(
    'SELECT * FROM shopping_items WHERE list_id = ? ORDER BY is_checked ASC, category ASC, name ASC;',
    [listId]
  );
  return rows.map(mapShoppingItem);
}

export async function createShoppingList(
  title: string,
  dateRangeLabel: string,
  items: AggregatedShoppingItemInput[]
): Promise<ShoppingList> {
  const db = await getDatabase();
  const createdAt = new Date().toISOString();
  let listId = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const res = await txn.runAsync(
      'INSERT INTO shopping_lists (title, date_range_label, created_at, source_key) VALUES (?, ?, ?, NULL);',
      [title.trim(), dateRangeLabel.trim(), createdAt]
    );
    listId = Number(res.lastInsertRowId);

    for (const item of items) {
      await txn.runAsync(
        `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked, is_manual, sources_json)
         VALUES (?, ?, ?, ?, 0, 0, ?);`,
        [
          listId,
          item.name.trim(),
          item.quantityText.trim(),
          item.category,
          JSON.stringify(item.sources ?? []),
        ]
      );
    }
  });

  return {
    id: listId,
    title: title.trim(),
    dateRangeLabel: dateRangeLabel.trim(),
    createdAt,
    sourceKey: null,
    totalItems: items.length,
    checkedItems: 0,
  };
}

export async function syncAutoShoppingList(
  dateRangeLabel: string,
  planItems: AggregatedShoppingItemInput[]
): Promise<ShoppingList> {
  const db = await getDatabase();
  const updatedAt = new Date().toISOString();
  const listTitle = 'Lista z aktywnego planu';
  let listId = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{ id: number }>(
      'SELECT id FROM shopping_lists WHERE source_key = ? LIMIT 1;',
      [AUTO_SHOPPING_LIST_SOURCE_KEY]
    );

    const checkedNames = new Set<string>();
    if (existing) {
      listId = existing.id;
      const oldItems = await txn.getAllAsync<{ name: string; is_checked: number }>(
        'SELECT name, is_checked FROM shopping_items WHERE list_id = ?;',
        [listId]
      );
      for (const old of oldItems) {
        if (old.is_checked === 1) {
          checkedNames.add(normalizeItemKey(old.name));
        }
      }
      await txn.runAsync(
        'UPDATE shopping_lists SET title = ?, date_range_label = ?, created_at = ? WHERE id = ?;',
        [listTitle, dateRangeLabel.trim(), updatedAt, listId]
      );
      // Preserve user-added manual items (is_manual = 1) while replacing auto-synced rows
      await txn.runAsync(
        'DELETE FROM shopping_items WHERE list_id = ? AND is_manual = 0;',
        [listId]
      );
    } else {
      const res = await txn.runAsync(
        'INSERT INTO shopping_lists (title, date_range_label, created_at, source_key) VALUES (?, ?, ?, ?);',
        [listTitle, dateRangeLabel.trim(), updatedAt, AUTO_SHOPPING_LIST_SOURCE_KEY]
      );
      listId = Number(res.lastInsertRowId);
    }

    for (const item of planItems) {
      const isChecked = checkedNames.has(normalizeItemKey(item.name)) ? 1 : 0;
      await txn.runAsync(
        `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked, is_manual, sources_json)
         VALUES (?, ?, ?, ?, ?, 0, ?);`,
        [
          listId,
          item.name.trim(),
          item.quantityText.trim(),
          item.category,
          isChecked,
          JSON.stringify(item.sources ?? []),
        ]
      );
    }
  });

  const stats = await db.getFirstAsync<{ total_items: number; checked_items: number }>(
    `SELECT COUNT(*) AS total_items,
            SUM(CASE WHEN is_checked = 1 THEN 1 ELSE 0 END) AS checked_items
     FROM shopping_items WHERE list_id = ?;`,
    [listId]
  );

  return {
    id: listId,
    title: listTitle,
    dateRangeLabel: dateRangeLabel.trim(),
    createdAt: updatedAt,
    sourceKey: AUTO_SHOPPING_LIST_SOURCE_KEY,
    totalItems: stats?.total_items ?? planItems.length,
    checkedItems: stats?.checked_items ?? 0,
  };
}

export async function appendItemsToLatestOrCreateList(
  recipeName: string,
  items: AggregatedShoppingItemInput[]
): Promise<{ listId: number; listTitle: string; createdNew: boolean }> {
  const db = await getDatabase();
  const latest = await db.getFirstAsync<{ id: number; title: string }>(
    'SELECT id, title FROM shopping_lists ORDER BY created_at DESC, id DESC LIMIT 1;'
  );

  if (!latest) {
    const created = await createShoppingList(
      `Składniki: ${recipeName}`,
      'Pojedynczy przepis',
      items
    );
    return { listId: created.id, listTitle: created.title, createdNew: true };
  }

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const item of items) {
      await txn.runAsync(
        `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked, is_manual, sources_json)
         VALUES (?, ?, ?, ?, 0, 1, ?);`,
        [
          latest.id,
          item.name.trim(),
          item.quantityText.trim(),
          item.category,
          JSON.stringify(item.sources ?? []),
        ]
      );
    }
  });

  return { listId: latest.id, listTitle: latest.title, createdNew: false };
}

export async function toggleShoppingItem(itemId: number, isChecked: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE shopping_items SET is_checked = ? WHERE id = ?;', [
    isChecked ? 1 : 0,
    itemId,
  ]);
}

export async function addManualShoppingItem(
  listId: number,
  name: string,
  quantityText: string,
  category: ShoppingCategory
): Promise<ShoppingItem> {
  const db = await getDatabase();
  const res = await db.runAsync(
    `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked, is_manual, sources_json)
     VALUES (?, ?, ?, ?, 0, 1, '[]');`,
    [listId, name.trim(), quantityText.trim() || '1 szt.', category]
  );

  return {
    id: Number(res.lastInsertRowId),
    listId,
    name: name.trim(),
    quantityText: quantityText.trim() || '1 szt.',
    category,
    isChecked: false,
    isManual: true,
    sources: [],
  };
}

export async function clearCheckedItems(listId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM shopping_items WHERE list_id = ? AND is_checked = 1;', [listId]);
}

export async function deleteShoppingItem(itemId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM shopping_items WHERE id = ?;', [itemId]);
}

export async function deleteShoppingList(listId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM shopping_lists WHERE id = ?;', [listId]);
}
