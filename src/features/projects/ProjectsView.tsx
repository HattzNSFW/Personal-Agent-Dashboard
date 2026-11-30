import { useMemo, useState, type FormEvent } from 'react'
import { Check, FolderKanban, Plus, Trash2 } from 'lucide-react'
import type { Project } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState, Field, Input } from '../../components/ui/Controls'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PresetsToolbar } from '../../components/ui/PresetsToolbar'
import { useWorkspace } from '../../state/context'
import { matchesQuery, sortBy, useViewPresets } from '../../lib/viewPresets'

const STATUS_LABEL: Record<Project['status'], string> = { active: 'Ativo', paused: 'Pausado', done: 'Concluído' }

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'active', label: 'Ativos' },
  { id: 'paused', label: 'Pausados' },
  { id: 'done', label: 'Concluídos' },
]

const SORTS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'name', label: 'Nome' },
  { id: 'deadline', label: 'Prazo' },
  { id: 'tasks', label: 'Tarefas' },
]

export function ProjectsView() {
  const { state, actions } = useWorkspace()
  const { filter, sort, query, density } = useViewPresets('projects').view
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({})
  const [deleteFor, setDeleteFor] = useState<Project | null>(null)

  const visibleProjects = useMemo(() => {
    const filtered = state.projects.filter((project) => {
      if (filter === 'active' && project.status !== 'active') return false
      if (filter === 'paused' && project.status !== 'paused') return false
      if (filter === 'done' && project.status !== 'done') return false
      return matchesQuery(query, [
        project.name,
        project.description,
        STATUS_LABEL[project.status],
        project.dueDate,
        ...project.tasks.map((task) => task.text),
      ])
    })
    return sortBy(filtered, sort, {
      recent: (project) => project.updatedAt,
      name: (project) => project.name,
      deadline: (project) => project.dueDate ?? '9999-12-31',
      tasks: (project) => project.tasks.length,
    })
  }, [state.projects, filter, sort, query])

  const compact = density === 'compact' ? 'is-compact' : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    actions.createProject({ name: n, description: description.trim() })
    setName(''); setDescription('')
  }

  return (
    <div className="content-inner module-view">
      <header className="module-view__header">
        <div>
          <span className="eyebrow">Personal OS</span>
          <h1>Projetos</h1>
          <p>Organize projetos reais com status, tarefas e prazos.</p>
        </div>
        <div className="module-view__summary"><span className="module-view__summary-value">{state.projects.filter((p) => p.status === 'active').length}</span><span>projetos ativos</span></div>
      </header>

      <form className="module-card module-form" onSubmit={submit}>
        <h2>Novo projeto</h2>
        <div className="module-form__grid">
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Site pessoal" maxLength={120} /></Field>
          <Field label="Descrição"><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Objetivo do projeto" maxLength={2000} /></Field>
        </div>
        <div className="module-form__actions"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Criar projeto</Button></div>
      </form>

      <section className="module-card">
        <div className="module-card__head"><h2><FolderKanban size={17} /> Projetos</h2><span className="badge">{visibleProjects.length}</span></div>
        <PresetsToolbar area="projects" filters={FILTERS} sorts={SORTS} placeholder="Buscar projetos..." />
        {visibleProjects.length ? (
          <div className={`project-grid ${compact}`}>
            {visibleProjects.map((project) => {
              const done = project.tasks.filter((t) => t.done).length
              const draft = taskDrafts[project.id] ?? ''
              return (
                <article key={project.id} className="project-card">
                  <div className="project-card__head">
                    <div>
                      <strong>{project.name}</strong>
                      <small className="muted">{done}/{project.tasks.length} tarefas{project.dueDate ? ` · Prazo: ${project.dueDate}` : ''}</small>
                    </div>
                    <div className="module-row__actions">
                      <select className="mini-select" value={project.status} onChange={(e) => actions.updateProject(project.id, { status: e.target.value as Project['status'] })}>
                        <option value="active">Ativo</option><option value="paused">Pausado</option><option value="done">Concluído</option>
                      </select>
                      <IconButton label="Excluir projeto" onClick={() => setDeleteFor(project)}><Trash2 size={15} /></IconButton>
                    </div>
                  </div>
                  {project.description && <p className="module-row__desc">{project.description}</p>}
                  <ul className="project-task-list">
                    {project.tasks.map((task) => (
                      <li key={task.id} className={task.done ? 'is-done' : ''}>
                        <button type="button" className="routine-check routine-check--sm" aria-pressed={task.done} onClick={() => actions.toggleProjectTask(project.id, task.id)}>{task.done && <Check size={12} />}</button>
                        <span>{task.text}</span>
                        <IconButton label="Remover tarefa" onClick={() => actions.deleteProjectTask(project.id, task.id)}><Trash2 size={14} /></IconButton>
                      </li>
                    ))}
                  </ul>
                  <form className="project-task-add" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { actions.addProjectTask(project.id, draft); setTaskDrafts((s) => ({ ...s, [project.id]: '' })) } }}>
                    <input value={draft} onChange={(e) => setTaskDrafts((s) => ({ ...s, [project.id]: e.target.value }))} placeholder="Nova tarefa..." maxLength={200} />
                    <Button type="submit" variant="ghost" size="sm" icon={<Plus size={14} />}>Adicionar</Button>
                  </form>
                </article>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<FolderKanban size={22} />}
            title={state.projects.length ? 'Nenhum projeto corresponde' : 'Nenhum projeto ainda'}
            description={state.projects.length ? 'Ajuste os filtros ou a busca para ver seus projetos.' : 'Crie um projeto e quebre em tarefas reais.'}
          />
        )}
      </section>

      <ConfirmDialog open={!!deleteFor} title={`Excluir “${deleteFor?.name ?? ''}”?`} description="O projeto e suas tarefas serão removidos." confirmLabel="Excluir" onCancel={() => setDeleteFor(null)} onConfirm={() => { if (deleteFor) actions.deleteProject(deleteFor.id); setDeleteFor(null) }} />
    </div>
  )
}
