// Accept either decimal separator, without silently rounding or guessing grouping.
export function parseEuroCents(value) {
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

export function decimalEuros(cents) {
  const digits = String(cents).replace('-', '').padStart(3, '0');
  return (cents < 0 ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}

export function summarizeFinances(entries) {
  // Missing reports are distinct from an explicitly reported zero.
  let income = null;
  let expense = null;
  let stateFunding = null;
  let debt = null;
  for (const entry of entries) {
    const cents = BigInt(entry.amountCents);
    if (entry.kind === 'debt') {
      if (!debt || entry.date > debt.date) debt = entry;
    } else if (entry.kind === 'expense') {
      expense = (expense ?? 0n) + cents;
    } else if (entry.kind === 'income' || entry.kind === 'stateFunding') {
      income = (income ?? 0n) + cents;
      if (entry.kind === 'stateFunding') stateFunding = (stateFunding ?? 0n) + cents;
    }
  }
  const net = income === null || expense === null ? null : income - expense;
  return { income, expense, stateFunding, net, debt };
}
