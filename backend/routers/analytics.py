import json
import pandas as pd
from datetime import date
from fastapi import APIRouter
from models.prompts import ANOMALY
from services import llm

router = APIRouter(prefix='/analytics', tags=['analytics'])


def _fallback_spend_insights(df: pd.DataFrame) -> str:
    if df.empty:
        return 'Not enough transactions to derive anomaly insights yet.'

    total = float(df['amount'].sum())
    tx_count = int(len(df))

    cat = (
        df.groupby('category', dropna=False)['amount']
        .sum()
        .sort_values(ascending=False)
    )
    top_cat = cat.index[0] if len(cat) else 'Uncategorized'
    top_cat_amt = float(cat.iloc[0]) if len(cat) else 0.0
    top_cat_share = (top_cat_amt / total * 100.0) if total > 0 else 0.0

    top_tx = df.sort_values('amount', ascending=False).iloc[0]
    top_amt = float(top_tx.get('amount', 0.0))
    top_tx_date = str(top_tx.get('date', ''))
    top_tx_cat = str(top_tx.get('category', ''))
    top_tx_desc = str(top_tx.get('description', '') or '').strip()

    lines = [
        f'Analyzed {tx_count} spends this month with total outflow ₹{total:,.0f}.',
        f'Your highest-spend category is {top_cat} at ₹{top_cat_amt:,.0f} ({top_cat_share:.1f}% of total).',
        f'Largest single transaction: ₹{top_amt:,.0f} on {top_tx_date} in {top_tx_cat}{(" — " + top_tx_desc) if top_tx_desc else ""}.',
        'If this category concentration is unplanned, add a tighter category budget and trigger alerts at 70–80% utilisation.',
    ]
    return ' '.join(lines)


@router.post('/anomalies')
async def detect_anomalies(body: dict):
    rows = body.get('rows', [])
    if not rows:
        return {'anomalies': []}

    df = pd.DataFrame(rows)
    df['amount'] = pd.to_numeric(df['amount'], errors='coerce').fillna(0)

    anomalies = []
    for cat, group in df.groupby('category'):
        if len(group) < 3:
            continue
        mean = group['amount'].mean()
        std  = group['amount'].std()
        if std == 0:
            continue
        for _, row in group.iterrows():
            z = (row['amount'] - mean) / std
            if abs(z) > 1.7:
                anomalies.append({
                    'category':    cat,
                    'amount':      row['amount'],
                    'mean':        round(mean, 2),
                    'z_score':     round(z, 2),
                    'direction':   'over' if z > 0 else 'under',
                    'description': row.get('description', ''),
                    'date':        row.get('date', ''),
                })

    if anomalies:
        prompt   = ANOMALY.format(today=str(date.today()), anomalies_json=json.dumps(anomalies[:10]))
        messages = [{'role': 'user', 'content': prompt}]
        try:
            narration = await llm.complete(messages, thinking=True)
        except Exception:
            narration = _fallback_spend_insights(df)
    else:
        narration = _fallback_spend_insights(df)

    return {'anomalies': anomalies, 'narration': narration}
