import { parseTimeToHour } from './csvParser';

const TIME_COLUMNS = ['入库时间', '入库日期', '时间'];
const MERCHANT_COLUMNS = ['商家名称', '商户名称', '商家', '商户'];
const STATUS_COLUMNS = ['质检状态', '检测状态', '检验状态', '订单履约状态', '履约状态', '状态'];
const INBOUND_QUANTITY_COLUMNS = ['入库件数', '入库数量'];
const QUANTITY_COLUMNS = [...INBOUND_QUANTITY_COLUMNS, '数量', '商品数量', '件数'];

interface MerchantStats {
  name: string;
  inbound: number;
  inQualityCheck: number;
}

export function analyzeInbound(rows: Record<string, unknown>[]) {
  const hourly = Array<number>(24).fill(0);
  const merchants = new Map<string, MerchantStats>();
  const headers = new Set(Object.keys(rows[0] ?? {}).map(key => key.trim()));
  const quantityColumn = QUANTITY_COLUMNS.find(key => headers.has(key));
  const requiredColumns: [string[], string][] = [
    [TIME_COLUMNS, '入库时间'],
    [MERCHANT_COLUMNS, '商家名称'],
    [STATUS_COLUMNS, '质检状态'],
  ];
  const missingColumns = requiredColumns
    .filter(([keys]) => keys.every(key => !headers.has(key)))
    .map(([, label]) => label);
  const hasInboundQuantity = quantityColumn !== undefined && INBOUND_QUANTITY_COLUMNS.includes(quantityColumn);
  let invalidQuantityRows = 0;
  let unassignedTimeRows = 0;
  const hasQualityPriceColumn = headers.has('质检价格');
  let qualityPriceTotalCents = 0;
  let missingQualityPriceRows = 0;

  for (const source of rows) {
    const row = Object.fromEntries(Object.entries(source).map(([key, value]) => [key.trim(), value]));
    if (hasQualityPriceColumn) {
      const priceCents = parseQualityPriceCents(row['质检价格']);
      if (priceCents === null) missingQualityPriceRows++;
      else qualityPriceTotalCents += priceCents;
    }

    const quantityText = quantityColumn ? String(row[quantityColumn] ?? '').trim() : '1';
    const quantity = Number(quantityText);
    if (!quantityText || !Number.isFinite(quantity) || quantity < 0) {
      invalidQuantityRows++;
      continue;
    }

    const hour = TIME_COLUMNS.map(key => parseTimeToHour(row[key])).find(value => value !== null);
    if (hour === undefined) unassignedTimeRows++;
    else hourly[hour] += quantity;

    const merchantName = firstText(row, MERCHANT_COLUMNS) || '未知商家';
    const status = firstText(row, STATUS_COLUMNS).replace(/\s/g, '');
    const merchant = merchants.get(merchantName) ?? { name: merchantName, inbound: 0, inQualityCheck: 0 };
    if (hasInboundQuantity || hour !== undefined) merchant.inbound += quantity;
    if (status === '质检中') merchant.inQualityCheck += quantity;
    merchants.set(merchantName, merchant);
  }

  return {
    hourly,
    merchants: [...merchants.values()].sort((a, b) =>
      b.inbound - a.inbound || b.inQualityCheck - a.inQualityCheck || a.name.localeCompare(b.name, 'zh-CN')
    ),
    unit: quantityColumn ? '件' : '单',
    quantityColumn,
    hasInboundQuantity,
    missingColumns,
    invalidQuantityRows,
    unassignedTimeRows,
    hasQualityPriceColumn,
    qualityPriceTotal: hasQualityPriceColumn && missingQualityPriceRows < rows.length
      ? qualityPriceTotalCents / 100
      : null,
    missingQualityPriceRows,
  };
}

function parseQualityPriceCents(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim().replace(/^[¥￥]\s*/, '').replace(/\s*元$/, '');
  const parts = /^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2})0*)?$/.exec(text);
  if (!parts) return null;
  const [, sign, whole, fraction = ''] = parts;
  const cents = Number(whole.replace(/,/g, '')) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return sign === '-' ? -cents : cents;
}

function firstText(row: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = String(row[key] ?? '').trim();
    if (value) return value;
  }
  return '';
}

export type InboundReport = ReturnType<typeof analyzeInbound> & { fileName: string };
