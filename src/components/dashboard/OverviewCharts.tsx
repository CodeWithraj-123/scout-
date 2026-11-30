'use client';

import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import { Card, CardContent, CardHeader } from '@/components/ui/primitives';

interface OverviewChartsProps {
  dailySeries: Array<{ date: string; count: number }>;
  categorySeries: Array<{ name: string; count: number }>;
  scoreSeries: Array<{ bucket: string; count: number; color: string }>;
}

export function OverviewCharts({
  dailySeries,
  categorySeries,
  scoreSeries,
}: OverviewChartsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card>
        <CardHeader>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
            Daily Lead Discovery
          </h3>
        </CardHeader>
        <CardContent className="h-56">
          {dailySeries.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--scout-muted)]">
              No discovery history yet
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries}>
                <defs>
                  <linearGradient id="scoutLime" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A3E635" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#A3E635" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="date"
                  stroke="#94A3B8"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#181E29',
                    borderColor: '#252F42',
                    fontSize: '12px',
                    borderRadius: '8px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#A3E635"
                  strokeWidth={2}
                  fill="url(#scoutLime)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
            Lead Category Distribution
          </h3>
        </CardHeader>
        <CardContent className="h-56">
          {categorySeries.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--scout-muted)]">
              No categorized leads yet
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categorySeries} layout="vertical" margin={{ left: 10 }}>
                <XAxis
                  type="number"
                  stroke="#94A3B8"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  stroke="#94A3B8"
                  fontSize={10}
                  width={95}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#181E29',
                    borderColor: '#252F42',
                    fontSize: '12px',
                    borderRadius: '8px',
                  }}
                />
                <Bar dataKey="count" fill="#A3E635" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
            Lead Score Distribution
          </h3>
        </CardHeader>
        <CardContent className="h-56 flex items-center">
          {scoreSeries.every((s) => s.count === 0) ? (
            <div className="flex w-full h-full items-center justify-center text-xs text-[var(--scout-muted)]">
              No scored leads yet
            </div>
          ) : (
            <div className="flex w-full items-center gap-3 h-full">
              <div className="flex-1 h-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={scoreSeries}
                      dataKey="count"
                      nameKey="bucket"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {scoreSeries.map((entry) => (
                        <Cell key={entry.bucket} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#181E29',
                        borderColor: '#252F42',
                        fontSize: '12px',
                        borderRadius: '8px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs pr-2">
                {scoreSeries.map((s) => (
                  <div key={s.bucket} className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="text-[var(--scout-muted)]">{s.bucket}</span>
                    <span className="font-semibold text-[var(--scout-text)]">
                      {s.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
