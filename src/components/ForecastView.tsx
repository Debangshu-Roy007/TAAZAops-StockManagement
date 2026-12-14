import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { generateDemandForecasts } from '../lib/analytics';
import type { WorkspaceSnapshot } from '../types/taaza';

interface ForecastViewProps {
  snapshot: WorkspaceSnapshot;
}

export const ForecastView: React.FC<ForecastViewProps> = ({ snapshot }) => {
  const forecasts = useMemo(
    () =>
      generateDemandForecasts(
        snapshot.products,
        snapshot.saleItems,
        snapshot.business.isDemo
      ),
    [snapshot.business.isDemo, snapshot.products, snapshot.saleItems]
  );

  const chartData = forecasts.map((f) => ({
    name: f.product.name.split(' ').slice(0, 2).join(' '),
    historical30d: f.historicalUnits30d,
    predicted14d: f.predicted14dDemand ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#111C16]">
          AI Demand Forecasting & Restock Plan
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Transparent weighted moving-average projections computed from recorded sale transactions. Never invents missing history.
        </p>
      </div>

      {/* Chart */}
      <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111C16]">
              Historical 30-Day Sales vs Projected 14-Day Demand
            </h2>
            <p className="text-xs text-slate-500">
              Products with fewer than 2 recorded transactions show insufficient history
            </p>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  borderRadius: '10px',
                  border: '1px solid #D1E7D8',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="historical30d" name="Actual Sold (30d)" fill="#86EFAC" radius={[4, 4, 0, 0]} />
              <Bar dataKey="predicted14d" name="Forecast (Next 14d)" fill="#14532D" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecast Table */}
      <div className="bg-white border border-emerald-950/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F6FAF7] border-b border-emerald-950/10 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4 text-right">Historical (30d / 7d)</th>
                <th className="py-3 px-4 text-right">Forecast (7d / 14d)</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4 text-right">Suggested Restock</th>
                <th className="py-3 px-4">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-950/10 text-sm">
              {forecasts.map((f) => (
                <tr key={f.product.id} className="hover:bg-emerald-50/25">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#111C16]">{f.product.name}</p>
                    <p className="text-xs font-mono-num text-slate-500">
                      On hand: {f.product.currentStock} {f.product.unit} · Min {f.product.minStockLevel}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs">
                    {f.historicalUnits30d} / {f.recent7dUnits} {f.product.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#14532D]">
                    {f.predicted7dDemand !== null
                      ? `${f.predicted7dDemand} / ${f.predicted14dDemand} ${f.product.unit}`
                      : 'Insufficient sales history'}
                    {f.isDemoBaseline && (
                      <span className="block text-[11px] font-normal text-amber-700">
                        Demo sample baseline
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs capitalize">
                    <span
                      className={`font-semibold ${
                        f.confidence === 'high'
                          ? 'text-emerald-800'
                          : f.confidence === 'medium'
                            ? 'text-slate-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {f.confidence === 'insufficient' ? 'Insufficient history' : f.confidence}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-bold">
                    {f.suggestedRestockQty > 0 ? (
                      <span className="text-amber-700">
                        +{f.suggestedRestockQty} {f.product.unit}
                      </span>
                    ) : (
                      <span className="text-emerald-800">Stock sufficient</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-md">
                    {f.explanation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
