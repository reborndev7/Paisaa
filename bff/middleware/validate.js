import { z } from 'zod'

// Open-ended payment-mode string (user-defined). 32-char cap is the same as
// the schema's TEXT column constraint we use elsewhere; the trim avoids
// whitespace-only entries.
const paymentModeSchema = z.string().min(1).max(32).trim()

export const expenseSchema = z.object({
  date:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount:       z.number().positive().max(10_000_000),
  description:  z.string().min(1).max(200).trim(),
  category:     z.string().min(1).max(50).trim(),
  payment_mode: paymentModeSchema,
  is_credit:    z.boolean().default(false),
  is_loan:      z.boolean().default(false),
  loan_person:  z.string().max(100).optional(),
  emoji:        z.string().max(16).nullable().optional(),  // rows store null when no override
  card_key:     z.string().max(40).nullable().optional(),  // card a Credit Card Bill payment paid; undefined on edit = keep
  // Where an investment expense goes. type: mf | stock | asset | fd.
  invest_target: z.object({
    type:        z.enum(['mf', 'stock', 'asset', 'fd']),
    id:          z.number().int().positive().optional(),   // mf/stock/asset row
    bucket:      z.string().max(20).optional(),
    quantity:    z.number().positive().optional(),         // stocks
    fd:          z.object({                                // new FD
      name:          z.string().min(1).max(120),
      bank:          z.string().max(120).optional(),
      rate:          z.number().min(0).max(30),
      compounding:   z.enum(['Quarterly', 'Semi-annually', 'Annually']),
      maturity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }).optional(),
  }).nullable().optional(),
})

export const incomeSchema = z.object({
  date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount:      z.number().positive().max(10_000_000),
  description: z.string().min(1).max(200).trim(),
  category:    z.string().min(1).max(50).trim(),
  account:     z.string().min(1).max(60).trim().default('HDFC'),
  emoji:       z.string().max(16).nullable().optional(),
})

export const stockSchema = z.object({
  symbol:        z.string().min(1).max(20).transform(s => s.toUpperCase()),
  quantity:      z.number().positive(),
  avg_buy_price: z.number().positive(),
  buy_date:      z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes:         z.string().max(200).optional(),
})

export const budgetSchema = z.object({
  category:      z.string().min(1).max(50).trim(),
  monthly_limit: z.number().positive().max(10_000_000),
  alert_pct:     z.number().int().min(1).max(100).default(80),
})

export const recurringSchema = z.object({
  name:         z.string().min(1).max(100),
  amount:       z.number().positive().max(10_000_000),
  category:     z.string().min(1).max(50).trim(),
  payment_mode: paymentModeSchema,
  day_of_month: z.number().int().min(1).max(31).optional(),
})

export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body)
  if (!result.success) return res.status(400).json({ error: result.error.flatten() })
  req.body = result.data
  next()
}
