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
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          AI Demand Forecasting &amp; Restock Plan
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Transparent weighted moving-average projections computed from recorded sale transactions. Never invents missing history.
        </p>
      </div>

      {/* Chart */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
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
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0F172A',
                  border: '1px solid #1E293B',
                  borderRadius: '10px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                  boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.35)',
                }}
                itemStyle={{ color: '#F8FAFC' }}
                labelStyle={{ color: '#94A3B8', fontWeight: 600 }}
              />
              <Bar dataKey="historical30d" name="Actual Sold (30d)" fill="#6EE7B7" radius={[4, 4, 0, 0]} />
              <Bar dataKey="predicted14d" name="Forecast (Next 14d)" fill="#064E3B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecast Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4 text-right">Historical (30d / 7d)</th>
                <th className="py-3 px-4 text-right">Forecast (7d / 14d)</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4 text-right">Suggested Restock</th>
                <th className="py-3 px-4">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-sm">
              {forecasts.map((f) => (
                <tr key={f.product.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{f.product.name}</p>
                    <p className="text-xs font-mono-num text-slate-500">
                      On hand: {f.product.currentStock} {f.product.unit} · Min {f.product.minStockLevel}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-700">
                    {f.historicalUnits30d} / {f.recent7dUnits} {f.product.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#064E3B]">
                    {f.predicted7dDemand !== null
                      ? `${f.predicted7dDemand} / ${f.predicted14dDemand} ${f.product.unit}`
                      : 'Insufficient sales history'}
                    {f.isDemoBaseline && (
                      <span className="block text-[11px] font-normal text-amber-600">
                        Demo sample baseline
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs capitalize">
                    <span
                      className={`font-semibold ${
                        f.confidence === 'high'
                          ? 'text-[#059669]'
                          : f.confidence === 'medium'
                            ? 'text-slate-700'
                            : 'text-amber-600'
                      }`}
                    >
                      {f.confidence === 'insufficient' ? 'Insufficient history' : f.confidence}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-bold">
                    {f.suggestedRestockQty > 0 ? (
                      <span className="text-amber-600">
                        +{f.suggestedRestockQty} {f.product.unit}
                      </span>
                    ) : (
                      <span className="text-[#059669]">Stock sufficient</span>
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
