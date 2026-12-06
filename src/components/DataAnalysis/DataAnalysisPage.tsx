import { useRef, useState, type ChangeEvent } from 'react';
import { BarChart3, FileSpreadsheet, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { analyzeInbound, type InboundReport } from '../../utils/inboundAnalysis';

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 });
const amount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hourLabel = (hour: number) => String(hour).padStart(2, '0') + ':00';

interface Props {
  report: InboundReport | null;
  setReport: (report: InboundReport | null) => void;
}

export function DataAnalysisPage({ report, setReport }: Props) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [merchantQuery, setMerchantQuery] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    setLoading(true);
    setReport(null);
    setMerchantQuery('');
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }) : [];
      if (!rows.length) {
        setError('第一张工作表没有可分析的数据。');
        return;
      }
      setReport({ ...analyzeInbound(rows), fileName: file.name });
    } catch {
      setError('无法读取 Excel，请检查文件格式后重新上传。');
    } finally {
      setLoading(false);
    }
  }

  const merchantTotal = report?.merchants.reduce((sum, merchant) => sum + merchant.inbound, 0) ?? 0;
  const qualityTotal = report?.merchants.reduce((sum, merchant) => sum + merchant.inQualityCheck, 0) ?? 0;
  const canShowInbound = report && (report.hasInboundQuantity || !report.missingColumns.includes('入库时间'));
  const canShowQuality = report && !report.missingColumns.includes('质检状态');
  const visibleMerchants = report?.merchants.filter(merchant =>
    merchant.name.toLowerCase().includes(merchantQuery.trim().toLowerCase())
  ) ?? [];
  const merchantMax = report?.merchants.reduce(
    (maximum, merchant) => Math.max(maximum, merchant.inbound, merchant.inQualityCheck), 1
  ) ?? 1;

  return (
    <div className="container mx-auto max-w-6xl px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-slate-700/70 bg-slate-900/60 p-6 sm:p-8">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <BarChart3 className="h-6 w-6 shrink-0 text-[#FFBE98]" aria-hidden="true" />
            <h2 className="text-2xl font-semibold text-slate-50">入库时段分析</h2>
          </div>
          {report && <p className="mt-2 break-all text-sm text-slate-400">{report.fileName}</p>}
        </div>
        <input ref={fileInput} type="file" accept=".xlsx,.xls" onChange={handleFileChange} className="hidden" />
        <button type="button" className="glass-button disabled:opacity-60" disabled={loading} onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          {loading ? '正在分析…' : report ? '更换 Excel' : '上传 Excel'}
        </button>
      </header>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-950/40 p-4 text-sm text-red-200">{error}</p>}
      {!report && !error && !loading && (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-600 p-12 text-center text-slate-300">
          <FileSpreadsheet className="h-8 w-8 text-[#FFBE98]" aria-hidden="true" />
          <p>上传 QIC 订单导出的 Excel，查看每小时入库量和商家质检情况。</p>
        </div>
      )}

      {report && (
        <div className="mt-6 space-y-6">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
            {[
              { label: '入库总量', value: canShowInbound ? merchantTotal : null, color: 'text-[#FFBE98]' },
              { label: '质检中总量', value: canShowQuality ? qualityTotal : null, color: 'text-teal-300' },
            ].map(metric => (
              <div key={metric.label} className="rounded-2xl border border-slate-700/70 bg-slate-900/55 p-4 sm:p-6">
                <dt className="text-sm text-slate-400">{metric.label}</dt>
                <dd className={`mt-2 break-words text-3xl font-semibold tabular-nums ${metric.color}`}>
                  {metric.value === null ? '—' : number.format(metric.value)}
                  {metric.value !== null && <span className="ml-2 text-sm text-slate-400">{report.unit}</span>}
                </dd>
              </div>
            ))}
            <div className="col-span-2 rounded-2xl border border-slate-700/70 bg-slate-900/55 p-4 sm:col-span-1 sm:p-6">
              <dt className="text-sm text-slate-400">质检价格合计</dt>
              <dd className="mt-2 break-words text-3xl font-semibold tabular-nums text-sky-300">
                {report.qualityPriceTotal === null ? '—' : amount.format(report.qualityPriceTotal)}
                {report.qualityPriceTotal !== null && <span className="ml-2 text-sm text-slate-400">元</span>}
              </dd>
              <dd className="mt-1 text-sm text-slate-400">
                {!report.hasQualityPriceColumn && '表中缺少「质检价格」列。'}
                {report.hasQualityPriceColumn && report.qualityPriceTotal === null && '「质检价格」列没有有效金额。'}
                {report.qualityPriceTotal !== null && (report.missingQualityPriceRows > 0
                  ? `已汇总有效金额，跳过 ${report.missingQualityPriceRows} 行空白或无效价格。`
                  : '按当前订单表汇总。')}
              </dd>
            </div>
          </dl>
          <p className="text-sm leading-relaxed text-slate-400">
            {report.quantityColumn ? `按「${report.quantityColumn}」汇总。` : '按记录统计，每行计 1 单。'}
            {report.missingColumns.length > 0 && ` 未找到字段：${report.missingColumns.join('、')}。`}
            {report.invalidQuantityRows > 0 && ` 已跳过 ${report.invalidQuantityRows} 行空白或无效数量。`}
            {report.unassignedTimeRows > 0 && ` 有 ${report.unassignedTimeRows} 行缺少有效入库时间，未归入小时图。`}
          </p>

          <section className="rounded-2xl border border-slate-700/70 bg-slate-900/55 p-4 sm:p-6" aria-labelledby="hourly-inbound-title">
            <h3 id="hourly-inbound-title" className="text-lg font-semibold text-slate-50">每小时入库量</h3>
            <p className="mt-1 text-sm text-slate-400">按入库时间的小时汇总，多天数据合并显示。</p>
            {report.missingColumns.includes('入库时间') ? (
              <p className="mt-6 text-sm text-slate-400">需要入库时间列才能绘制小时图。</p>
            ) : <HourlyChart hourly={report.hourly} unit={report.unit} />}
          </section>

          <section className="rounded-2xl border border-slate-700/70 bg-slate-900/55 p-4 sm:p-6" aria-labelledby="merchant-inbound-title">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h3 id="merchant-inbound-title" className="text-lg font-semibold text-slate-50">各商家入库与质检中数量</h3>
                <p className="mt-1 text-sm text-slate-400">共 {report.merchants.length} 个商家，按入库量降序排列。</p>
              </div>
              <input type="search" aria-label="搜索商家" placeholder="搜索商家"
                value={merchantQuery} onChange={event => setMerchantQuery(event.target.value)}
                className="glass-input w-full sm:w-56" />
            </div>
            <div className="my-5 flex flex-wrap gap-5 text-sm text-slate-300">
              <span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-[#FFBE98]" />入库总量（{report.unit}）</span>
              <span><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-teal-300" />质检中（{report.unit}）</span>
            </div>
            {visibleMerchants.length ? (
              <ul tabIndex={0} aria-label="商家对比" className="max-h-[36rem] divide-y divide-slate-700/60 overflow-y-auto pr-2">
                {visibleMerchants.map(merchant => (
                  <li key={merchant.name} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_3fr] sm:items-center sm:gap-6">
                    <span className="break-all text-sm font-medium text-slate-100">{merchant.name}</span>
                    <div className="space-y-1.5">
                      <MerchantBar label="入库总量" value={canShowInbound ? merchant.inbound : null} max={merchantMax} color="bg-[#FFBE98]" />
                      <MerchantBar label="质检中" value={canShowQuality ? merchant.inQualityCheck : null} max={merchantMax} color="bg-teal-300" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="py-5 text-center text-sm text-slate-400">没有符合条件的商家。</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function HourlyChart({ hourly, unit }: { hourly: number[]; unit: string }) {
  const peak = Math.max(...hourly);
  const step = Math.max(1, Math.ceil(peak / 4));
  const limit = step * 4;
  return (
    <div className="mt-3 overflow-x-auto pb-2 pt-5" tabIndex={0} role="region" aria-label="24 小时入库柱状图">
      <div className="flex min-w-[840px] gap-3">
        <div aria-hidden="true" className="relative h-48 w-14 shrink-0 text-right text-xs tabular-nums text-slate-400">
          {[4, 3, 2, 1, 0].map(tick => (
            <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${tick * 25}%` }}>{number.format(tick * step)}</span>
          ))}
        </div>
        <div className="relative flex-1">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-48">
            {[0, 25, 50, 75, 100].map(line => (
              <div key={line} className="absolute inset-x-0 border-t border-slate-700/80" style={{ bottom: `${line}%` }} />
            ))}
          </div>
          <ol className="relative grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1">
            {hourly.map((value, hour) => (
              <li key={hour} title={`${hourLabel(hour)} · ${number.format(value)} ${unit}`} className="group min-w-0 text-center">
                <span className="sr-only">{number.format(value)} {unit}</span>
                <div className="flex h-48 items-end justify-center" aria-hidden="true">
                  <div className={`relative w-2/3 rounded-t bg-gradient-to-t from-[#d98e6b] to-[#FFBE98] ${value === peak && peak > 0 ? 'ring-1 ring-[#ffe2d0]' : ''}`}
                    style={{ height: `${value / limit * 100}%`, minHeight: value > 0 ? 2 : 0 }}>
                    {value > 0 && <span className="absolute bottom-full left-1/2 -translate-x-1/2 pb-1 text-[10px] tabular-nums text-slate-200">{number.format(value)}</span>}
                  </div>
                </div>
                <span className="mt-2 block text-[10px] tabular-nums text-slate-400">{hourLabel(hour)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function MerchantBar({ label, value, max, color }: { label: string; value: number | null; max: number; color: string }) {
  return (
    <div className="flex items-center gap-3 text-xs tabular-nums">
      <div className="h-2 flex-1 rounded-full bg-slate-800" aria-hidden="true">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${(value ?? 0) / max * 100}%` }} />
      </div>
      <span className="min-w-12 text-right text-slate-300"><span className="sr-only">{label}：</span>{value === null ? '—' : number.format(value)}</span>
    </div>
  );
}
