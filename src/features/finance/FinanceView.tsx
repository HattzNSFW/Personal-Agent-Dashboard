import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDownCircle, ArrowUpCircle, Plus, Trash2, Wallet } from 'lucide-react'
import type { FinanceData } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input, Segmented } from '../../components/ui/Controls'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'expense', label: 'Saídas' },
  { id: 'income', label: 'Entradas' },
]

const SORTS = [
  { id: 'date', label: 'Data' },
  { id: 'amount', label: 'Valor' },
  { id: 'category', label: 'Categoria' },
]

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function FinanceView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('finance').view
  const [kind, setKind] = useState<FinanceData['transactions'][number]['kind']>('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')

  const month = date.slice(0, 7)
  const summary = useMemo(() => {
    const tx = state.finance.transactions.filter((t) => t.date.startsWith(month))
    const income = tx.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amountCents, 0)
    const expense = tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amountCents, 0)
    return { income, expense, balance: income - expense }
  }, [state.finance.transactions, month])

  const visibleTransactions = useMemo(() => {
    const filtered = state.finance.transactions.filter((tx) => {
      if (filter === 'expense' && tx.kind !== 'expense') return false
      if (filter === 'income' && tx.kind !== 'income') return false
      return matchesQuery(query, [
        tx.category,
        tx.note,
        tx.date,
        tx.kind === 'income' ? 'Entrada' : 'Saída',
        formatBRL(tx.amountCents),
      ])
    })
    return sortBy(filtered, sort, {
      date: (tx) => new Date(`${tx.date}T00:00:00`).getTime(),
      amount: (tx) => tx.amountCents,
      category: (tx) => tx.category,
    }).slice(0, 100)
  }, [state.finance.transactions, filter, sort, query])

  const compact = density === 'compact' ? 'is-compact' : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = Math.round(Number(amount.replace(',', '.')) * 100)
    if (!Number.isFinite(value) || value <= 0) return
    actions.addFinanceTransaction({ kind, amountCents: value, category: category.trim() || (kind === 'income' ? 'Receita' : 'Despesa'), date, note: note.trim() })
    setAmount(''); setNote('')
  }

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Finanças</h1>
          <p>Controle simples e real de entradas e saídas, salvo localmente.</p>
        </div>
        <div className="module-view__summary"><span className="module-view__summary-value">{formatBRL(summary.balance)}</span><span>saldo em {month}</span></div>
      </header>

      <div className="finance-summary">
        <div className="finance-stat"><ArrowUpCircle size={18} /><div><small>Entradas</small><strong>{formatBRL(summary.income)}</strong></div></div>
        <div className="finance-stat"><ArrowDownCircle size={18} /><div><small>Saídas</small><strong>{formatBRL(summary.expense)}</strong></div></div>
        <div className="finance-stat"><Wallet size={18} /><div><small>Saldo</small><strong>{formatBRL(summary.balance)}</strong></div></div>
      </div>

      <form className="module-card module-form" onSubmit={submit}>
        <h2>Nova transação</h2>
        <div className="module-form__grid">
          <Field label="Tipo"><Segmented ariaLabel="Tipo" value={kind} options={[{ value: 'expense', label: 'Saída' }, { value: 'income', label: 'Entrada' }]} onChange={setKind} /></Field>
          <Field label="Valor (R$)"><Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" inputMode="decimal" /></Field>
          <Field label="Categoria"><Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Ex.: Alimentação" maxLength={60} /></Field>
          <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Nota (opcional)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Detalhe rápido" maxLength={200} /></Field>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Adicionar</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head"><h2><Wallet size={17} /> Transações</h2><span className="badge">{visibleTransactions.length}</span></div>
        <PresetsToolbar area="finance" filters={FILTERS} sorts={SORTS} placeholder="Buscar transações..." />
        {visibleTransactions.length ? (
          <ul className={`module-list ${compact}`}>
            {visibleTransactions.map((tx) => (
              <li key={tx.id} className="module-row">
                <div className="module-row__body">
                  <div className="module-row__title"><strong>{tx.category}</strong><span className={`status-pill ${tx.kind === 'income' ? 'status-pill--done' : 'status-pill--paused'}`}>{tx.kind === 'income' ? 'Entrada' : 'Saída'}</span></div>
                  <small className="muted">{tx.date}{tx.note ? ` · ${tx.note}` : ''}</small>
                </div>
                <strong className={tx.kind === 'income' ? 'amount-positive' : 'amount-negative'}>{tx.kind === 'income' ? '+' : '-'} {formatBRL(tx.amountCents)}</strong>
                <div className="module-row__actions"><IconButton label="Excluir" onClick={() => actions.deleteFinanceTransaction(tx.id)}><Trash2 size={16} /></IconButton></div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Wallet size={22} />}
            title={state.finance.transactions.length ? 'Nenhuma transação corresponde' : 'Nenhuma transação ainda'}
            description={state.finance.transactions.length ? 'Ajuste os filtros ou a busca para ver as transações.' : 'Registre entradas e saídas para ter um controle real.'}
          />
        )}
      </section>
    </div>
  )
}
