import { useMemo, useState, type FormEvent } from 'react'
import { Database, Plus, Trash2 } from 'lucide-react'
import type { DatabaseColumnType, DatabaseDef } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const COL_TYPES: Array<{ value: DatabaseColumnType; label: string }> = [
  { value: 'text', label: 'Texto' }, { value: 'number', label: 'Número' }, { value: 'select', label: 'Seleção' }, { value: 'date', label: 'Data' }, { value: 'checkbox', label: 'Checkbox' },
]

const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'recent', label: 'Recentes' },
  { id: 'rows', label: 'Com linhas' },
]

const SORTS = [
  { id: 'name', label: 'Nome' },
  { id: 'recent', label: 'Recentes' },
  { id: 'rows', label: 'Linhas' },
]

const RECENT_WINDOW = 7 * 24 * 60 * 60 * 1000

export function DatabasesView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('databases').view
  const [name, setName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [colName, setColName] = useState('')
  const [colType, setColType] = useState<DatabaseColumnType>('text')
  const [deleteFor, setDeleteFor] = useState<DatabaseDef | null>(null)

  const visibleDatabases = useMemo(() => {
    const cutoff = Date.now() - RECENT_WINDOW
    const filtered = state.databases.filter((db) => {
      if (filter === 'recent' && db.updatedAt < cutoff) return false
      if (filter === 'rows' && db.rows.length === 0) return false
      return matchesQuery(query, [
        db.name,
        db.description,
        ...db.columns.map((column) => column.name),
        ...db.rows.flatMap((row) => Object.values(row.cells).map(String)),
      ])
    })
    return sortBy(filtered, sort, {
      name: (db) => db.name,
      recent: (db) => db.updatedAt,
      rows: (db) => db.rows.length,
    })
  }, [state.databases, filter, sort, query])

  const selected = useMemo(
    () => visibleDatabases.find((db) => db.id === selectedId) ?? visibleDatabases[0] ?? null,
    [visibleDatabases, selectedId],
  )
  const activeId = selected?.id ?? null
  const compact = density === 'compact' ? 'is-compact' : ''

  const createDb = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const id = actions.createDatabase({ name: n })
    setName(''); setSelectedId(id)
  }

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Bases de dados</h1>
          <p>Tabelas simples e reais para organizar informações do seu jeito.</p>
        </div>
        <div className="module-view__summary"><span className="module-view__summary-value">{state.databases.length}</span><span>bases</span></div>
      </header>

      <form className="module-card module-form" onSubmit={createDb}>
        <h2>Nova base</h2>
        <div className="module-form__grid">
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Leituras, Clientes..." maxLength={120} /></Field>
        </div>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Criar base</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head">
          <h2><Database size={17} /> {selected ? selected.name : 'Suas bases'}</h2>
          {selected && <div className="module-row__actions"><Button variant="ghost" size="sm" onClick={() => actions.addDatabaseRow(selected.id)} icon={<Plus size={14} />}>Linha</Button><Button variant="ghost" size="sm" onClick={() => setDeleteFor(selected)}>Excluir base</Button></div>}
        </div>
        {state.databases.length ? (
          <>
            <PresetsToolbar area="databases" filters={FILTERS} sorts={SORTS} placeholder="Buscar bases..." />
            {visibleDatabases.length ? (
              <div className="db-layout">
                <div className={`db-list ${compact}`}>
                  {visibleDatabases.map((db) => (
                    <button key={db.id} type="button" className={`db-list__item ${db.id === activeId ? 'is-active' : ''}`} onClick={() => setSelectedId(db.id)}>
                      <strong>{db.name}</strong><small>{db.rows.length} linhas · {db.columns.length} colunas</small>
                    </button>
                  ))}
                </div>
                {selected && (
                  <div className="db-table-wrap">
                    <div className="db-col-add">
                      <Input value={colName} onChange={(e) => setColName(e.target.value)} placeholder="Nova coluna" maxLength={80} />
                      <select className="mini-select" value={colType} onChange={(e) => setColType(e.target.value as DatabaseColumnType)}>{COL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
                      <Button variant="ghost" size="sm" onClick={() => { if (colName.trim()) { actions.addDatabaseColumn(selected.id, { name: colName, type: colType }); setColName('') } }}>Adicionar coluna</Button>
                    </div>
                    <div className="db-table-scroll">
                      <table className="db-table">
                        <thead><tr>{selected.columns.map((col) => <th key={col.id}><div className="db-th"><span>{col.name}</span><button type="button" onClick={() => actions.removeDatabaseColumn(selected.id, col.id)} title="Remover coluna">×</button></div></th>)}<th></th></tr></thead>
                        <tbody>
                          {selected.rows.map((row) => (
                            <tr key={row.id}>
                              {selected.columns.map((col) => {
                                const v = row.cells[col.id]
                                if (col.type === 'checkbox') return <td key={col.id}><input type="checkbox" checked={v === true} onChange={(e) => actions.updateDatabaseCell(selected.id, row.id, col.id, e.target.checked)} /></td>
                                if (col.type === 'number') return <td key={col.id}><input className="db-cell" type="number" value={typeof v === 'number' ? v : ''} onChange={(e) => actions.updateDatabaseCell(selected.id, row.id, col.id, e.target.value === '' ? null : Number(e.target.value))} /></td>
                                if (col.type === 'date') return <td key={col.id}><input className="db-cell" type="date" value={typeof v === 'string' ? v : ''} onChange={(e) => actions.updateDatabaseCell(selected.id, row.id, col.id, e.target.value || null)} /></td>
                                if (col.type === 'select') return <td key={col.id}><select className="db-cell" value={typeof v === 'string' ? v : ''} onChange={(e) => actions.updateDatabaseCell(selected.id, row.id, col.id, e.target.value || null)}><option value=""></option>{(col.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select></td>
                                return <td key={col.id}><input className="db-cell" value={typeof v === 'string' ? v : ''} onChange={(e) => actions.updateDatabaseCell(selected.id, row.id, col.id, e.target.value)} /></td>
                              })}
                              <td><IconButton label="Excluir linha" onClick={() => actions.deleteDatabaseRow(selected.id, row.id)}><Trash2 size={14} /></IconButton></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {!selected.rows.length && <p className="muted" style={{ padding: '12px 0' }}>Nenhuma linha ainda. Adicione uma linha para começar.</p>}
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={<Database size={22} />}
                title="Nenhuma base corresponde"
                description="Ajuste os filtros ou a busca para ver suas bases."
              />
            )}
          </>
        ) : <EmptyState icon={<Database size={22} />} title="Nenhuma base ainda" description="Crie uma base de dados para organizar informações em tabela." />}
      </section>

      <ConfirmDialog open={!!deleteFor} title={`Excluir “${deleteFor?.name ?? ''}”?`} description="A base e todos os seus dados serão removidos." confirmLabel="Excluir" onCancel={() => setDeleteFor(null)} onConfirm={() => { if (deleteFor) actions.deleteDatabase(deleteFor.id); setDeleteFor(null); setSelectedId(null) }} />
    </div>
  )
}
