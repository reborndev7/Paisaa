// Generic starter categories. Users add/remove their own via the Settings tab.
// Anything containing "credit" in PAYMENT_MODES is treated as a credit-card
// charge by the running-balance walker (see bff/services/runningBalance.js).
export const CATEGORIES_LIST = [
  'Groceries', 'Food', 'Rent', 'Bills', 'Transport', 'Travel',
  'Shopping', 'Entertainment', 'Health', 'Investments',
  'Credit Card Bill', 'Loan', 'Misc',
]

export const PAYMENT_MODES = [
  'UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Wallet', 'Other',
]

export const TABS = [
  { id: 'dashboard',   label: 'Dashboard',   icon: '📊' },
  { id: 'expenses',    label: 'Expenses',    icon: '💸' },
  { id: 'income',      label: 'Income',      icon: '💰' },
  { id: 'investments', label: 'Investments', icon: '💼' },
  { id: 'recurring',   label: 'Recurring',   icon: '🔄' },
  { id: 'trends',      label: 'Trends',      icon: '📈' },
  { id: 'settings',    label: 'Settings',    icon: '⚙️' },
]

export const MARKET_OPEN_IST = { open: '09:15', close: '15:30' }

export const cardVariants = {
  hidden:  { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.25, 0.46, 0.45, 0.94] } },
  exit:    { opacity: 0, y: -8, transition: { duration: 0.15 } },
}

export const slideInRight = {
  hidden:  { opacity: 0, x: 40 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.25, ease: 'easeOut' } },
  exit:    { opacity: 0, x: 40, transition: { duration: 0.18 } },
}

export const tabVariants = {
  enter:  (dir) => ({ x: dir > 0 ? 40 : -40, opacity: 0 }),
  center: { x: 0, opacity: 1, transition: { duration: 0.22, ease: 'easeOut' } },
  exit:   (dir) => ({ x: dir < 0 ? 40 : -40, opacity: 0, transition: { duration: 0.16 } }),
}
