import { useState, type FormEvent } from 'react'
import { Check, ChevronDown, Grid2X2, List, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import { IconButton } from './Button'
import { useViewPresets, type PresetArea } from '../../lib/viewPresets'

export interface PresetOption {
  id: string
  label: string
}

interface PresetsToolbarProps {
  area: PresetArea
  filters: PresetOption[]
  sorts: PresetOption[]
  placeholder?: string
}

/** Barra de painel/presets reutilizável: filtros, busca, ordem, densidade e presets salvos. */
export function PresetsToolbar({ area, filters, sorts, placeholder = 'Buscar...' }: PresetsToolbarProps) {
  const { view, presets, activeId, setView, applyPreset, savePreset, removePreset } = useViewPresets(area)
  const [name, setName] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) return
    void savePreset(name)
    setName('')
  }

  return (
    <div className="area-toolbar">
      <div className="area-toolbar__filters" role="group" aria-label="Filtros">
        {filters.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className={`area-toolbar__filter ${view.filter === filter.id ? 'is-active' : ''}`}
            aria-pressed={view.filter === filter.id}
            onClick={() => setView({ filter: filter.id })}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <div className="area-toolbar__tools">
        <label className="area-toolbar__search">
          <Search size={15} aria-hidden="true" />
          <input
            value={view.query}
            onChange={(event) => setView({ query: event.target.value })}
            placeholder={placeholder}
            aria-label={placeholder}
            maxLength={120}
          />
        </label>

        <label className="area-toolbar__sort">
          <SlidersHorizontal size={14} aria-hidden="true" />
          <select value={view.sort} onChange={(event) => setView({ sort: event.target.value })} aria-label="Ordenar por">
            {sorts.map((sort) => <option key={sort.id} value={sort.id}>{sort.label}</option>)}
          </select>
        </label>

        <div className="area-toolbar__density" role="group" aria-label="Densidade">
          <IconButton label="Visualização confortável" active={view.density === 'comfortable'} onClick={() => setView({ density: 'comfortable' })}>
            <Grid2X2 size={15} />
          </IconButton>
          <IconButton label="Visualização compacta" active={view.density === 'compact'} onClick={() => setView({ density: 'compact' })}>
            <List size={15} />
          </IconButton>
        </div>

        <details className="area-toolbar__presets">
          <summary>
            <Plus size={14} aria-hidden="true" />
            Presets
            <ChevronDown size={13} aria-hidden="true" />
          </summary>
          <div className="area-toolbar__presets-panel">
            <div className="area-toolbar__presets-head">
              <strong>Presets de visualização</strong>
              <button type="button" onClick={() => applyPreset(null)} disabled={!activeId}>Limpar</button>
            </div>
            <form onSubmit={save} className="area-toolbar__presets-form">
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome do preset" aria-label="Nome do preset" maxLength={60} />
              <button type="submit" disabled={!name.trim()}><Plus size={14} /> Salvar</button>
            </form>
            <div className="area-toolbar__presets-list">
              {presets.length === 0 && <p className="area-toolbar__presets-empty">Salve os filtros atuais para reusar depois.</p>}
              {presets.map((preset) => (
                <div key={preset.id} className={`area-toolbar__preset ${activeId === preset.id ? 'is-active' : ''}`}>
                  <button type="button" className="area-toolbar__preset-apply" onClick={() => applyPreset(preset.id)}>
                    {activeId === preset.id ? <Check size={14} /> : <span className="area-toolbar__preset-dot" />}
                    <span>{preset.name}</span>
                  </button>
                  <button
                    type="button"
                    className="area-toolbar__preset-delete"
                    aria-label={confirmId === preset.id ? `Confirmar exclusão de ${preset.name}` : `Excluir ${preset.name}`}
                    onClick={() => {
                      if (confirmId === preset.id) { removePreset(preset.id); setConfirmId(null) }
                      else setConfirmId(preset.id)
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </div>
  )
}
