// Color names used by callers -> hex (matches the app's blue/emerald/amber palette).
export const chartColors = {
  blue: "#3b82f6",
  amber: "#f59e0b",
  emerald: "#10b981",
  violet: "#8b5cf6",
  gray: "#6b7280",
  rose: "#f43f5e",
  cyan: "#06b6d4",
  pink: "#ec4899",
};
export const AvailableChartColors = Object.keys(chartColors);
export const resolveColor = (c, i = 0) =>
  chartColors[c] || c || chartColors[AvailableChartColors[i % AvailableChartColors.length]];
