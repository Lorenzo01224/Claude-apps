import {
  createElement, LayoutDashboard, Wallet, ArrowLeftRight, ChartColumn, TrendingUp, Settings, Plus, Pencil, Trash2,
  Landmark, Banknote, CreditCard, PiggyBank, Mail, Smartphone, Coins, Sun, Moon, Search, Download, Upload,
  RotateCcw, ArrowUpRight, ArrowDownRight, X, Info, TriangleAlert, CalendarDays, ChevronLeft, ChevronRight,
  RefreshCw, History, ShieldCheck, Check, ArrowRight, Target, Repeat, Wand2,
} from 'lucide';

const ICONS = {
  dashboard: LayoutDashboard, wallet: Wallet, transfer: ArrowLeftRight, chart: ChartColumn, trending: TrendingUp,
  settings: Settings, plus: Plus, pencil: Pencil, trash: Trash2, landmark: Landmark, banknote: Banknote,
  'credit-card': CreditCard, 'piggy-bank': PiggyBank, mail: Mail, smartphone: Smartphone, coins: Coins,
  sun: Sun, moon: Moon, search: Search, download: Download, upload: Upload, restore: RotateCcw,
  up: ArrowUpRight, down: ArrowDownRight, close: X, info: Info, warning: TriangleAlert, calendar: CalendarDays,
  prev: ChevronLeft, next: ChevronRight, refresh: RefreshCw, history: History, shield: ShieldCheck,
  check: Check, arrow: ArrowRight, target: Target, repeat: Repeat, wand: Wand2,
};

export function icon(name, size = 18) {
  return createElement(ICONS[name] ?? Info, { width: size, height: size, 'aria-hidden': 'true', class: 'icon' });
}
