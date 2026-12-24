import { getDatabase } from '@/src/db/database';
import type {
  AggregatedShoppingItemInput,
  ShoppingCategory,
  ShoppingItem,
  ShoppingList,
} from '@/src/types/models';

interface ShoppingListRow {
  id: number;
  title: string;
  date_range_label: string;
  created_at: string;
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
}

function mapShoppingList(row: ShoppingListRow): ShoppingList {
  return {
    id: row.id,
    title: row.title,
    dateRangeLabel: row.date_range_label,
    createdAt: row.created_at,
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
  };
}

export async function getShoppingLists(): Promise<ShoppingList[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ShoppingListRow>(
    `SELECT
       sl.id, sl.title, sl.date_range_label, sl.created_at,
       COUNT(si.id) AS total_items,
       SUM(CASE WHEN si.is_checked = 1 THEN 1 ELSE 0 END) AS checked_items
     FROM shopping_lists sl
     LEFT JOIN shopping_items si ON si.list_id = sl.id
     GROUP BY sl.id
     ORDER BY sl.created_at DESC, sl.id DESC;`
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
      'INSERT INTO shopping_lists (title, date_range_label, created_at) VALUES (?, ?, ?);',
      [title.trim(), dateRangeLabel.trim(), createdAt]
    );
    listId = Number(res.lastInsertRowId);

    for (const item of items) {
      await txn.runAsync(
        `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked)
         VALUES (?, ?, ?, ?, 0);`,
        [listId, item.name.trim(), item.quantityText.trim(), item.category]
      );
    }
  });

  return {
    id: listId,
    title: title.trim(),
    dateRangeLabel: dateRangeLabel.trim(),
    createdAt,
    totalItems: items.length,
    checkedItems: 0,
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
        `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked)
         VALUES (?, ?, ?, ?, 0);`,
        [latest.id, item.name.trim(), item.quantityText.trim(), item.category]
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
    `INSERT INTO shopping_items (list_id, name, quantity_text, category, is_checked)
     VALUES (?, ?, ?, ?, 0);`,
    [listId, name.trim(), quantityText.trim() || '1 szt.', category]
  );

  return {
    id: Number(res.lastInsertRowId),
    listId,
    name: name.trim(),
    quantityText: quantityText.trim() || '1 szt.',
    category,
    isChecked: false,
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
