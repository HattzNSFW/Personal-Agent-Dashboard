import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import type { Block, BlockType, CalloutTone, ChartKind, Priority } from '../../types/domain'
import { IconButton } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { AutoChart, MiniCalendar } from '../../components/charts/Charts'
import { useWorkspace } from '../../state/context'
import { collectEvents, eventsFromRows, routineRows } from '../../lib/analytics'
import { PRIORITY_LABELS, PRIORITY_LEVELS, priorityOf } from '../../lib/priority'
import { BLOCK_TYPES } from '../../lib/blockTypes'
import { GALLERY } from '../../lib/gallery'
import { useAssetUrl } from '../../hooks/useAssetUrl'

interface BlockEditorProps {
  pageId: string
}

export function BlockEditor({ pageId }: BlockEditorProps) {
  const { state, actions } = useWorkspace()
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [deleteFor, setDeleteFor] = useState<Block | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(null)
  const blocks = state.blocks.filter((block) => block.pageId === pageId).sort((a, b) => a.order - b.order)

  const handleDrop = (targetId: string) => {
    if (!dragId || !dropTarget || dropTarget.id !== targetId) return
    actions.moveBlock(dragId, targetId, dropTarget.position)
    setDragId(null)
    setDropTarget(null)
  }

  const addBlock = (type: BlockType, afterId: string | null) => {
    actions.createBlock(pageId, type, afterId)
    setMenuFor(null)
    setAddMenuOpen(false)
  }

  if (!blocks.length) {
    return (
      <div className="blocks">
        <button type="button" className="blocks__add-empty" onClick={() => setAddMenuOpen(true)}>
          <Plus size={16} /> Adicionar um bloco para começar
        </button>
        {addMenuOpen && <BlockTypeMenu onSelect={(type) => addBlock(type, null)} onClose={() => setAddMenuOpen(false)} />}
        <ConfirmDialog
          open={deleteFor !== null}
          title="Excluir bloco?"
          description="Este bloco será removido permanentemente."
          confirmLabel="Excluir"
          onCancel={() => setDeleteFor(null)}
          onConfirm={() => { if (deleteFor) actions.deleteBlock(deleteFor.id); setDeleteFor(null) }}
        />
      </div>
    )
  }

  return (
    <div className="blocks">
      {blocks.map((block, index) => (
        <BlockRow
          key={block.id}
          block={block}
          index={index}
          total={blocks.length}
          menuOpen={menuFor === block.id}
          onToggleMenu={() => setMenuFor(menuFor === block.id ? null : block.id)}
          onSelectType={(type) => addBlock(type, block.id)}
          onCloseMenu={() => setMenuFor(null)}
          onDelete={() => setDeleteFor(block)}
          dragging={dragId === block.id}
          dropPosition={dropTarget?.id === block.id ? dropTarget.position : null}
          onDragStartBlock={() => setDragId(block.id)}
          onDragEndBlock={() => { setDragId(null); setDropTarget(null) }}
          onDragOverBlock={(position) => {
            if (!dragId || dragId === block.id) return
            setDropTarget({ id: block.id, position })
          }}
          onDragLeaveBlock={() => setDropTarget((current) => (current?.id === block.id ? null : current))}
          onDropBlock={() => handleDrop(block.id)}
        />
      ))}
      <div className="blocks__footer">
        <button type="button" onClick={() => setAddMenuOpen((current) => !current)}>
          <Plus size={15} /> Adicionar bloco
        </button>
        {addMenuOpen && <BlockTypeMenu onSelect={(type) => addBlock(type, null)} onClose={() => setAddMenuOpen(false)} />}
      </div>
      <ConfirmDialog
        open={deleteFor !== null}
        title="Excluir bloco?"
        description="Este bloco será removido permanentemente."
        confirmLabel="Excluir"
        onCancel={() => setDeleteFor(null)}
        onConfirm={() => { if (deleteFor) actions.deleteBlock(deleteFor.id); setDeleteFor(null) }}
      />
    </div>
  )
}

interface BlockRowProps {
  block: Block
  index: number
  total: number
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  onSelectType: (type: BlockType) => void
  onDelete: () => void
  dragging: boolean
  dropPosition: 'before' | 'after' | null
  onDragStartBlock: () => void
  onDragEndBlock: () => void
  onDragOverBlock: (position: 'before' | 'after') => void
  onDragLeaveBlock: () => void
  onDropBlock: () => void
}

function BlockRow({
  block, index, total, menuOpen, onToggleMenu, onCloseMenu, onSelectType, onDelete,
  dragging, dropPosition, onDragStartBlock, onDragEndBlock, onDragOverBlock, onDragLeaveBlock, onDropBlock,
}: BlockRowProps) {
  const { state, actions } = useWorkspace()
  const [galleryOpen, setGalleryOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const assetUrl = useAssetUrl(block.type === 'image' || block.type === 'file' ? block.assetId : null)
  const galleryUrl = GALLERY.some((image) => image.src === block.url) ? block.url ?? null : null
  const imageSrc = assetUrl ?? galleryUrl

  const update = (patch: Partial<Block>) => actions.updateBlock(block.id, patch)

  const onTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === '/' && block.text === '') {
      event.preventDefault()
      onToggleMenu()
    }
  }

  const upload = async (file: File | undefined, kind: 'image' | 'file') => {
    if (!file) return
    try {
      const asset = await actions.addAsset(file, kind)
      update({ assetId: asset.id, url: '', caption: kind === 'file' ? asset.name : block.caption })
    } catch (error) {
      actions.notify(error instanceof Error ? error.message : 'Não foi possível adicionar o arquivo.')
    }
  }

  const renderContent = () => {
    switch (block.type) {
      case 'divider':
        return <hr className="block-divider" />
      case 'heading':
      case 'subheading':
        return (
          <AutoTextarea
            value={block.text}
            className={`block-input block-input--${block.type}`}
            placeholder={block.type === 'heading' ? 'Título' : 'Subtítulo'}
            onChange={(text) => update({ text })}
            onKeyDown={onTextKeyDown}
          />
        )
      case 'todo': {
        const priority = priorityOf(block)
        return (
          <div className="block-todo">
            <input
              type="checkbox"
              checked={Boolean(block.checked)}
              aria-label="Concluir item"
              onChange={(event) => {
                if (event.target.checked) actions.completeTask(block.id)
                else update({ checked: false })
              }}
            />
            <AutoTextarea
              value={block.text}
              className={`block-input ${block.checked ? 'is-checked' : ''}`}
              placeholder="Item da lista"
              onChange={(text) => update({ text })}
              onKeyDown={onTextKeyDown}
            />
            <select
              className="block-todo__priority"
              data-priority={priority}
              aria-label="Prioridade da tarefa"
              title="Prioridade: 1 é o padrão, 3 é a mais alta"
              value={priority}
              onChange={(event) => actions.setBlockPriority(block.id, Number(event.target.value) as Priority)}
            >
              {PRIORITY_LEVELS.map((level) => (
                <option key={level} value={level}>{level} · {PRIORITY_LABELS[level]}</option>
              ))}
            </select>
          </div>
        )
      }
      case 'bulleted':
      case 'numbered':
        return (
          <div className="block-list">
            <span className="block-list__marker">{block.type === 'bulleted' ? '•' : `${index + 1}.`}</span>
            <AutoTextarea
              value={block.text}
              className="block-input"
              placeholder="Item da lista"
              onChange={(text) => update({ text })}
              onKeyDown={onTextKeyDown}
            />
          </div>
        )
      case 'quote':
        return (
          <blockquote className="block-quote">
            <AutoTextarea value={block.text} className="block-input" placeholder="Citação" onChange={(text) => update({ text })} onKeyDown={onTextKeyDown} />
          </blockquote>
        )
      case 'callout':
        return (
          <div className={`block-callout block-callout--${block.tone ?? 'info'}`}>
            <span>💡</span>
            <div>
              <select aria-label="Tom do callout" value={block.tone ?? 'info'} onChange={(event) => update({ tone: event.target.value as CalloutTone })}>
                <option value="info">Informação</option>
                <option value="idea">Ideia</option>
                <option value="warning">Atenção</option>
                <option value="success">Sucesso</option>
              </select>
              <AutoTextarea value={block.text} className="block-input" placeholder="Escreva o destaque" onChange={(text) => update({ text })} onKeyDown={onTextKeyDown} />
            </div>
          </div>
        )
      case 'code':
        return (
          <div className="block-code">
            <input
              className="block-code__lang"
              value={block.language ?? ''}
              aria-label="Linguagem"
              placeholder="linguagem"
              onChange={(event) => update({ language: event.target.value })}
            />
            <AutoTextarea value={block.text} className="block-input" placeholder="// seu código" onChange={(text) => update({ text })} />
          </div>
        )
      case 'link':
        return (
          <div className="block-link">
            <input
              className="block-input"
              value={block.text}
              placeholder="Descrição do link"
              onChange={(event) => update({ text: event.target.value })}
            />
            <input
              className="block-input"
              value={block.url ?? ''}
              placeholder="https://…"
              onChange={(event) => update({ url: event.target.value })}
            />
            {/^https?:\/\//i.test(block.url ?? '') && (
              <a href={block.url} target="_blank" rel="noopener noreferrer">Abrir link ↗</a>
            )}
          </div>
        )
      case 'image':
        return (
          <div className="block-media">
            {imageSrc ? (
              <div className="block-media__frame">
                <img src={imageSrc} alt={block.caption || 'Imagem do bloco'} />
                <IconButton label="Remover imagem" onClick={() => update({ assetId: null, url: '' })}><X size={15} /></IconButton>
              </div>
            ) : (
              <div className="block-media__empty">
                <button type="button" onClick={() => fileRef.current?.click()}><Upload size={15} /> Enviar imagem</button>
                <button type="button" onClick={() => setGalleryOpen((current) => !current)}>Usar galeria</button>
                {galleryOpen && (
                  <div className="gallery-grid gallery-grid--inline">
                    {GALLERY.map((image) => (
                      <button key={image.id} type="button" title={image.name} onClick={() => { update({ url: image.src, assetId: null }); setGalleryOpen(false) }}>
                        <img src={image.src} alt={image.name} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <input className="block-input" value={block.caption ?? ''} placeholder="Legenda (opcional)" onChange={(event) => update({ caption: event.target.value })} />
          </div>
        )
      case 'file':
        return (
          <div className="block-media">
            {block.assetId ? (
              <div className="block-file">
                <span>📎</span>
                <strong>{block.caption || 'Arquivo'}</strong>
                {assetUrl && <a href={assetUrl} download={block.caption || 'arquivo'}>Baixar</a>}
                <IconButton label="Remover arquivo" onClick={() => update({ assetId: null })}><X size={15} /></IconButton>
              </div>
            ) : (
              <button type="button" className="block-media__upload" onClick={() => fileRef.current?.click()}>
                <Upload size={15} /> Enviar arquivo
              </button>
            )}
          </div>
        )
      case 'table': {
        const rows = block.rows ?? []
        const setCell = (rowIndex: number, columnIndex: number, value: string) => {
          update({ rows: rows.map((row, r) => row.map((cell, c) => (r === rowIndex && c === columnIndex ? value : cell))) })
        }
        return (
          <div className="block-table">
            <table>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, columnIndex) => (
                      <td key={columnIndex}>
                        <input value={cell} onChange={(event) => setCell(rowIndex, columnIndex, event.target.value)} aria-label={`Célula ${rowIndex + 1}, ${columnIndex + 1}`} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="block-table__actions">
              <button type="button" onClick={() => update({ rows: [...rows, Array(Math.max(1, rows[0]?.length ?? 2)).fill('')] })}>+ linha</button>
              <button type="button" onClick={() => update({ rows: rows.map((row) => [...row, '']) })}>+ coluna</button>
            </div>
          </div>
        )
      }
      case 'chart': {
        const kinds: ChartKind[] = ['tasks', 'spaces', 'activity', 'routines', 'manual']
        const kind: ChartKind = kinds.includes(block.caption as ChartKind) ? block.caption as ChartKind : 'tasks'
        const routineSnapshot = routineRows(state.pages, state.blocks, state.setup.answers, block.pageId)
        return (
          <div className="block-chart">
            <div className="block-chart__head">
              <input
                className="block-input"
                value={block.text}
                aria-label="Título do gráfico"
                placeholder="Título do gráfico"
                onChange={(event) => update({ text: event.target.value })}
              />
              <select
                aria-label="Tipo de gráfico"
                value={kind}
                onChange={(event) => {
                  const next = event.target.value as ChartKind
                  const rows = !block.rows?.length
                    ? next === 'manual'
                      ? [['Item', 'Valor'], ['', '']]
                      : next === 'routines'
                        ? routineSnapshot
                        : block.rows
                    : block.rows
                  update({ caption: next, rows })
                }}
              >
                <option value="tasks">Tarefas</option>
                <option value="spaces">Blocos por espaço</option>
                <option value="activity">Atividade</option>
                <option value="routines">Rotinas</option>
                <option value="manual">Valores manuais</option>
              </select>
              <button
                type="button"
                className="chart-ai-button"
                title="Atualizar com os dados deste espaço"
                onClick={() => actions.updateChartWithAI(block.id)}
              >
                <Sparkles size={14} /> IA
              </button>
            </div>
            <p className="block-chart__hint">
              {kind === 'routines'
                ? 'Escopo: apenas este espaço. Os checklists de rotina concluídos viram dados do gráfico; edite os valores quando quiser.'
                : 'Escopo: apenas este espaço (esta página e suas subpáginas).'}
            </p>
            <AutoChart
              kind={kind}
              rows={block.rows ?? []}
              pages={state.pages}
              blocks={state.blocks}
              scopePageId={block.pageId}
              answers={state.setup.answers}
            />
            {kind === 'routines' && (
              <div className="block-chart__data">
                <button
                  type="button"
                  className="chart-ai-button"
                  onClick={() => update({ caption: 'manual', rows: block.rows?.length ? block.rows : routineSnapshot })}
                >
                  <Pencil size={13} /> Editar valores
                </button>
              </div>
            )}
            {kind === 'manual' && (
              <div className="block-chart__data">
                <span className="block-chart__hint">Primeira linha = cabeçalho. Demais linhas = nome e valor.</span>
                <DataRows rows={block.rows ?? []} onChange={(rows) => update({ rows })} />
              </div>
            )}
          </div>
        )
      }
      case 'calendar':
        return (
          <div className="block-calendar">
            <input
              className="block-input"
              value={block.text}
              aria-label="Título do calendário"
              placeholder="Título do calendário"
              onChange={(event) => update({ text: event.target.value })}
            />
            <MiniCalendar compact events={collectEvents(state.pages, eventsFromRows(block.rows ?? []))} />
            <div className="block-calendar__data">
              <span className="block-chart__hint">Eventos locais: data (AAAA-MM-DD) e descrição.</span>
              <DataRows rows={block.rows ?? []} onChange={(rows) => update({ rows })} />
            </div>
          </div>
        )
      default:
        return (
          <AutoTextarea
            value={block.text}
            className="block-input"
            placeholder="Escreva algo ou digite / para escolher um bloco"
            onChange={(text) => update({ text })}
            onKeyDown={onTextKeyDown}
          />
        )
    }
  }

  return (
    <div
      className={`block block--${block.type}${dragging ? ' is-dragging' : ''}${dropPosition ? ` is-drop-${dropPosition}` : ''}`}
      onDragOver={(event) => {
        if (dragging) return
        event.preventDefault()
        const rect = event.currentTarget.getBoundingClientRect()
        const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        onDragOverBlock(position)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) onDragLeaveBlock()
      }}
      onDrop={(event) => {
        event.preventDefault()
        onDropBlock()
      }}
    >
      <div className="block__gutter">
        <IconButton label="Adicionar bloco" onClick={onToggleMenu}><Plus size={15} /></IconButton>
        <span
          className="block__handle"
          title="Arraste para reorganizar"
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', block.id)
            onDragStartBlock()
          }}
          onDragEnd={onDragEndBlock}
        >
          <GripVertical size={14} />
        </span>
      </div>
      <div className="block__content">
        {block.example && (
          <span className="block__example" title="Bloco de exemplo: edite para contar nas estatísticas">
            <Pencil size={10} /> Exemplo
          </span>
        )}
        {renderContent()}
      </div>
      <div className="block__tools">
        <IconButton label="Mover para cima" disabled={index === 0} onClick={() => actions.nudgeBlock(block.id, 'up')}><ArrowUp size={14} /></IconButton>
        <IconButton label="Mover para baixo" disabled={index === total - 1} onClick={() => actions.nudgeBlock(block.id, 'down')}><ArrowDown size={14} /></IconButton>
        <IconButton label="Excluir bloco" onClick={onDelete}><Trash2 size={14} /></IconButton>
      </div>
      {menuOpen && <BlockTypeMenu onSelect={onSelectType} onClose={onCloseMenu} />}
      <input
        ref={fileRef}
        type="file"
        className="sr-only"
        accept={block.type === 'image' ? 'image/png,image/jpeg,image/webp,image/gif,image/avif' : undefined}
        onChange={(event) => {
          void upload(event.target.files?.[0], block.type === 'image' ? 'image' : 'file')
          event.target.value = ''
        }}
      />
    </div>
  )
}

function AutoTextarea({ value, onChange, onKeyDown, className = '', placeholder }: {
  value: string
  onChange: (value: string) => void
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  className?: string
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.max(element.scrollHeight, 26)}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
    />
  )
}

function BlockTypeMenu({ onSelect, onClose }: { onSelect: (type: BlockType) => void; onClose: () => void }) {
  return (
    <div className="block-menu">
      <div className="block-menu__head">
        <strong>Escolher bloco</strong>
        <IconButton label="Fechar menu" onClick={onClose}><X size={14} /></IconButton>
      </div>
      <div className="block-menu__list">
        {BLOCK_TYPES.map((item) => (
          <button key={item.type} type="button" onClick={() => onSelect(item.type)}>
            <span>{item.icon}</span>
            <span><strong>{item.label}</strong><small>{item.hint}</small></span>
          </button>
        ))}
      </div>
      <p className="block-menu__hint">Dica: digite “/” em um bloco vazio para abrir este menu.</p>
    </div>
  )
}

function DataRows({ rows, onChange }: { rows: string[][]; onChange: (rows: string[][]) => void }) {
  return (
    <div className="data-rows">
      {rows.map((row, rowIndex) => (
        <div className="data-rows__row" key={rowIndex}>
          {row.map((cell, columnIndex) => (
            <input
              key={columnIndex}
              value={cell}
              aria-label={`Dado ${rowIndex + 1}, ${columnIndex + 1}`}
              onChange={(event) => onChange(rows.map((current, r) => (
                r === rowIndex ? current.map((value, c) => (c === columnIndex ? event.target.value : value)) : current
              )))}
            />
          ))}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, Array(Math.max(1, rows[0]?.length ?? 2)).fill('')])}>
        + linha
      </button>
    </div>
  )
}
