/** Grafici Chart.js (inclusi nel pacchetto, nessun CDN). Colori letti dal tema CSS. */
import {
  Chart, DoughnutController, BarController, LineController, ArcElement, BarElement, LineElement, PointElement,
  CategoryScale, LinearScale, Tooltip, Legend,
} from 'chart.js';
import { h } from './dom.js';
import { formatMoney, formatCompact } from '../core/money.js';

Chart.register(DoughnutController, BarController, LineController, ArcElement, BarElement, LineElement,
  PointElement, CategoryScale, LinearScale, Tooltip, Legend);

const live = new Set();
export function destroyCharts() {
  live.forEach((c) => c.destroy());
  live.clear();
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function mount(config, label, height) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const box = h('div', { class: 'chart', style: `height:${height}px` }, canvas);
  // il grafico si crea quando il contenitore è nella pagina
  queueMicrotask(() => {
    if (!canvas.isConnected) return;
    Chart.defaults.font.family = css('--font');
    Chart.defaults.color = css('--text-2');
    live.add(new Chart(canvas, config()));
  });
  return box;
}

const baseOptions = () => ({
  responsive: true,
  maintainAspectRatio: false,
  transitions: { resize: { animation: { duration: 0 } } },
  animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 350 },
});

const tooltip = (label) => ({
  backgroundColor: css('--tooltip-bg'), titleColor: '#fff', bodyColor: '#fff', padding: 10, cornerRadius: 8,
  callbacks: { label },
});

const axes = () => ({
  x: { grid: { display: false }, border: { color: css('--axis') } },
  y: { beginAtZero: true, grid: { color: css('--grid') }, border: { display: false }, ticks: { callback: (v) => formatCompact(v * 100), maxTicksLimit: 6 } },
});

const legend = { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8 } };

export function donutChart(slices, label) {
  return mount(() => ({
    type: 'doughnut',
    data: {
      labels: slices.map((s) => s.label),
      datasets: [{ data: slices.map((s) => s.value / 100), backgroundColor: slices.map((s) => s.color), borderColor: css('--surface'), borderWidth: 2 }],
    },
    options: {
      ...baseOptions(), cutout: '70%',
      plugins: { legend: { display: false }, tooltip: tooltip((c) => ` ${formatMoney(slices[c.dataIndex].value)}`) },
    },
  }), label, 200);
}

/** series: [{label, values(cent), token}] */
export function barChart(labels, series, label) {
  return mount(() => ({
    type: 'bar',
    data: {
      labels,
      datasets: series.map((s) => ({
        label: s.label, data: s.values.map((v) => v / 100), backgroundColor: css(s.token),
        borderRadius: 4, maxBarThickness: 36, categoryPercentage: 0.6, barPercentage: 0.9,
      })),
    },
    options: {
      ...baseOptions(), scales: axes(), interaction: { mode: 'index', intersect: false },
      plugins: { legend, tooltip: tooltip((c) => ` ${c.dataset.label}: ${formatMoney(Math.round(c.raw * 100))}`) },
    },
  }), label, 260);
}

export function lineChart(labels, series, label, { fromZero = true } = {}) {
  return mount(() => ({
    type: 'line',
    data: {
      labels,
      datasets: series.map((s) => ({
        label: s.label, data: s.values.map((v) => v / 100), borderColor: css(s.token), backgroundColor: css(s.token),
        borderWidth: 2, pointRadius: labels.length > 30 ? 0 : 3.5, pointHoverRadius: 5, tension: 0,
      })),
    },
    options: {
      ...baseOptions(), scales: fromZero ? axes() : { ...axes(), y: { ...axes().y, beginAtZero: false, ticks: { callback: (v) => `${v.toLocaleString('it-IT')} €` } } }, interaction: { mode: 'index', intersect: false },
      plugins: { legend, tooltip: tooltip((c) => ` ${c.dataset.label}: ${formatMoney(Math.round(c.raw * 100))}`) },
    },
  }), label, 260);
}
