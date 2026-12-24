import { getDatabase } from '@/src/db/database';
import type { DailyAdjustment } from '@/src/types/models';

interface AdjustmentRow {
  id: number;
  date: string;
  kcal_delta: number;
  protein_delta: number;
  carbs_delta: number;
  fat_delta: number;
  reason: string;
  source_log_id: number | null;
  created_at: string;
}

function mapAdjustment(row: AdjustmentRow): DailyAdjustment {
  return {
    id: row.id,
    date: row.date,
    kcalDelta: row.kcal_delta,
    proteinDelta: row.protein_delta,
    carbsDelta: row.carbs_delta,
    fatDelta: row.fat_delta,
    reason: row.reason,
    sourceLogId: row.source_log_id,
    createdAt: row.created_at,
  };
}

export async function getAdjustmentsByDate(date: string): Promise<DailyAdjustment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<AdjustmentRow>(
    'SELECT * FROM daily_adjustments WHERE date = ? ORDER BY created_at DESC, id DESC;',
    [date]
  );
  return rows.map(mapAdjustment);
}

export async function getAdjustmentsInRange(
  startDate: string,
  endDate: string
): Promise<DailyAdjustment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<AdjustmentRow>(
    'SELECT * FROM daily_adjustments WHERE date >= ? AND date <= ? ORDER BY date ASC, id ASC;',
    [startDate, endDate]
  );
  return rows.map(mapAdjustment);
}

export interface AddAdjustmentInput {
  date: string;
  kcalDelta: number;
  proteinDelta: number;
  carbsDelta: number;
  fatDelta: number;
  reason: string;
  sourceLogId?: number | null;
}

export async function addDailyAdjustments(items: AddAdjustmentInput[]): Promise<void> {
  if (items.length === 0) return;
  const db = await getDatabase();
  const createdAt = new Date().toISOString();

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const item of items) {
      await txn.runAsync(
        `INSERT INTO daily_adjustments (
          date, kcal_delta, protein_delta, carbs_delta, fat_delta,
          reason, source_log_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          item.date,
          Math.round(item.kcalDelta),
          Math.round(item.proteinDelta),
          Math.round(item.carbsDelta),
          Math.round(item.fatDelta),
          item.reason,
          item.sourceLogId ?? null,
          createdAt,
        ]
      );
    }
  });
}

export async function deleteAdjustment(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM daily_adjustments WHERE id = ?;', [id]);
}
