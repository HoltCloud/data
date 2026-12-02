import { describe, expect, it } from 'vitest';
import { analyzeInbound } from './inboundAnalysis';

describe('inbound analysis', () => {
  it('uses QIC quantities and separates hourly and merchant totals', () => {
    const report = analyzeInbound([
      { 入库时间: '00:00', 商家名称: ' 商家甲 ', 入库件数: 2, 订单履约状态: ' 质检中' },
      { 入库时间: '23:59', 商家名称: '商家甲', 入库件数: 3, 订单履约状态: '已出仓' },
      { 入库时间: '', 商家名称: '商家乙', 入库件数: 4, 订单履约状态: '质检中' },
      { 入库时间: '17:10', 商家名称: '商家乙', 入库件数: '', 订单履约状态: '质检中' },
    ]);

    expect(report.hourly).toHaveLength(24);
    expect(report.hourly[0]).toBe(2);
    expect(report.hourly[23]).toBe(3);
    expect(report.merchants).toEqual([
      { name: '商家甲', inbound: 5, inQualityCheck: 2 },
      { name: '商家乙', inbound: 4, inQualityCheck: 4 },
    ]);
    expect(report.missingColumns).toEqual([]);
    expect(report.invalidQuantityRows).toBe(1);
    expect(report.unassignedTimeRows).toBe(1);
  });

  it('counts rows when there is no quantity column and combines days by hour', () => {
    const report = analyzeInbound([
      { 入库时间: '2026-12-01 03:25:00', 商户名称: '甲', 履约状态: '质检中' },
      { 入库时间: '2026-12-02 03:40:00', 商户名称: '甲', 履约状态: '待质检' },
    ]);

    expect(report.unit).toBe('单');
    expect(report.hourly[3]).toBe(2);
    expect(report.merchants).toEqual([{ name: '甲', inbound: 2, inQualityCheck: 1 }]);
  });
});
