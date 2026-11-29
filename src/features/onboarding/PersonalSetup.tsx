import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Plus, Sparkles } from 'lucide-react'
import type { DetailLevel, SetupAnswers, WorkspacePlanItem } from '../../types/domain'
import { Button, IconButton } from '../../components/ui/Button'
import { BrandMark } from '../../components/ui/BrandMark'
import { EmojiPicker } from '../../components/ui/EmojiPicker'
import { Field, Input, Textarea } from '../../components/ui/Controls'
import { Modal } from '../../components/ui/Modal'
import { useWorkspace } from '../../state/context'
import { answerValue, DEFAULT_DETAIL, DETAIL_LEVELS, emptyAnswers, setAnswer, toggleAnswer, visibleQuestions } from '../../lib/setup'
import { childrenForTemplate, generatePlan, TEMPLATES } from '../../lib/templates'
import { createId } from '../../lib/id'

export function PersonalSetup() {
  const { state, actions } = useWorkspace()
  const [answers, setAnswers] = useState<SetupAnswers>(() => {
    const saved = state.setup.answers
    if (!saved) return emptyAnswers
    return {
      ...emptyAnswers,
      ...saved,
      detail: DETAIL_LEVELS.includes(saved.detail as DetailLevel) ? saved.detail : DEFAULT_DETAIL,
    }
  })
  const [step, setStep] = useState(0)
  const [phase, setPhase] = useState<'questions' | 'preview'>('questions')
  const [plan, setPlan] = useState<WorkspacePlanItem[]>([])
  const [addOpen, setAddOpen] = useState(false)

  const questions = useMemo(() => visibleQuestions(answers), [answers])
  const question = questions[Math.min(step, questions.length - 1)]
  const selected = question ? answerValue(answers, question.id) : []
  const needsSelection =
    !!question &&
    !question.optional &&
    (question.kind === 'single' || question.kind === 'multi') &&
    (question.options?.length ?? 0) > 0
  const canContinue = !needsSelection || selected.length > 0
  const detailLevel = answers.detail ?? DEFAULT_DETAIL
  const scaleActive = (value: number) => detailLevel === value
  // After "Refazer Personal Setup" the completed flag is false, so detect an
  // existing workspace from its pages to offer a safe way out.
  const hasWorkspace = state.pages.length > 0

  useEffect(() => {
    if (step >= questions.length) setStep(Math.max(0, questions.length - 1))
  }, [questions.length, step])

  const goNext = () => {
    if (!canContinue) return
    if (step < questions.length - 1) setStep(step + 1)
    else {
      setPlan(generatePlan(answers))
      setPhase('preview')
    }
  }

  const updateItem = (id: string, patch: Partial<WorkspacePlanItem>) => {
    setPlan((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const nudgeItem = (index: number, direction: 'up' | 'down') => {
    const other = direction === 'up' ? index - 1 : index + 1
    if (other < 0 || other >= plan.length) return
    setPlan((current) => {
      const next = [...current]
      ;[next[index], next[other]] = [next[other], next[index]]
      return next
    })
  }

  const addTemplate = (key: string) => {
    const template = TEMPLATES.find((entry) => entry.key === key)
    if (!template) return
    const children = childrenForTemplate(template, detailLevel).map((child) => ({
      id: createId('plan-child'),
      title: child.title,
      icon: child.icon,
      selected: true,
    }))
    setPlan((current) => [
      ...current,
      { id: createId('plan'), templateKey: key, title: template.label, icon: template.icon, selected: true, children },
    ])
    setAddOpen(false)
  }

  return (
    <div className="setup">
      <aside className="setup__brand">
        <BrandMark className="brand-mark--large" />
        <div>
          <h1>Personal OS</h1>
          <p>Seu espaço para pensar, planejar e acompanhar a própria vida. Tudo permanece no seu navegador.</p>
        </div>
        <div className="setup__brand-note">
          <Sparkles size={16} />
          <span>Personal Setup</span>
        </div>
      </aside>

      <main className="setup__main">
        {phase === 'questions' ? (
          <div className="setup__card" key={question?.id}>
            <div className="setup__progress">
              <div className="setup__progress-track">
                <span style={{ width: `${((step + 1) / questions.length) * 100}%` }} />
              </div>
              <span>{String(step + 1).padStart(2, '0')} / {String(questions.length).padStart(2, '0')}</span>
            </div>

            <div className="setup__question">
              <span className="eyebrow">Configuração inicial</span>
              <h2>{question?.title}</h2>
              <p>{question?.subtitle}</p>
            </div>

            <div className="setup__options">
              {question?.kind === 'single' && question.options?.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`choice-card ${selected.includes(option.value) ? 'is-selected' : ''}`}
                  onClick={() => setAnswers((current) => setAnswer(current, question.id, option.value))}
                >
                  <span className="choice-card__icon">{option.icon}</span>
                  <span className="choice-card__text">
                    <strong>{option.label}</strong>
                    {option.description && <small>{option.description}</small>}
                  </span>
                  <span className="choice-card__check"><Check size={14} /></span>
                </button>
              ))}

              {question?.kind === 'multi' && question.options?.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`choice-card ${selected.includes(option.value) ? 'is-selected' : ''}`}
                  aria-pressed={selected.includes(option.value)}
                  onClick={() => setAnswers((current) => toggleAnswer(current, question.id, option.value))}
                >
                  <span className="choice-card__icon">{option.icon}</span>
                  <span className="choice-card__text">
                    <strong>{option.label}</strong>
                    {option.description && <small>{option.description}</small>}
                  </span>
                  <span className="choice-card__check"><Check size={14} /></span>
                </button>
              ))}

              {question?.kind === 'scale' && (
                <div className="scale">
                  <span>{question.minLabel}</span>
                  <div className="scale__steps">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-label={`Nível ${value}${value === DEFAULT_DETAIL ? ' (padrão)' : ''}`}
                        aria-pressed={scaleActive(value)}
                        className={scaleActive(value) ? 'is-selected' : ''}
                        onClick={() => setAnswers((current) => setAnswer(current, 'detail', String(value)))}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                  <span>{question.maxLabel}</span>
                </div>
              )}

              {question?.kind === 'text' && (
                <Field label="Anotação livre">
                  <Textarea
                    value={answers.notes.geral ?? ''}
                    placeholder="Escreva se quiser. Esta etapa é opcional."
                    onChange={(event) => setAnswers((current) => setAnswer(current, 'notes', event.target.value))}
                  />
                </Field>
              )}

              {question?.allowOther && selected.includes('Outro') && (
                <Field label="Conte com as suas palavras">
                  <Input
                    value={answers.notes[question.id] ?? ''}
                    placeholder="Ex.: organizar minha coleção de discos"
                    onChange={(event) => setAnswers((current) => ({
                      ...current,
                      notes: { ...current.notes, [question.id]: event.target.value },
                    }))}
                  />
                </Field>
              )}
            </div>

            <div className="setup__footer">
              <div className="setup__footer-left">
                {hasWorkspace && (
                  <Button variant="ghost" onClick={actions.resumeWorkspace} icon={<ArrowLeft size={16} />}>
                    Voltar ao meu espaço
                  </Button>
                )}
                {step > 0 ? (
                  <Button variant="ghost" onClick={() => setStep(step - 1)} icon={<ArrowLeft size={16} />}>
                    Voltar
                  </Button>
                ) : (
                  !hasWorkspace && (
                    <Button variant="ghost" onClick={() => actions.completeSetup(null, generatePlan(null))} icon={<ArrowLeft size={16} />}>
                      Pular setup
                    </Button>
                  )
                )}
              </div>
              <div className="setup__footer-right">
                {question?.optional && <Button variant="ghost" onClick={goNext}>Pular etapa</Button>}
                <Button
                  variant="primary"
                  onClick={goNext}
                  icon={<ArrowRight size={16} />}
                  disabled={!canContinue}
                  title={canContinue ? undefined : 'Selecione pelo menos uma opção para continuar'}
                >
                  {step === questions.length - 1 ? 'Ver estrutura' : 'Continuar'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="setup__card setup__card--preview">
            <div className="setup__question">
              <span className="eyebrow">Estrutura sugerida</span>
              <h2>Este é o seu ponto de partida</h2>
              <p>
                Cada espaço vem com um modelo editável no nível {detailLevel}. Renomeie, reordene ou remova o que não fizer sentido.
                Páginas criadas por você depois ficam vazias.
              </p>
            </div>

            <div className="plan-list">
              {plan.map((item, index) => (
                <div key={item.id} className={`plan-item ${item.selected ? '' : 'is-disabled'}`}>
                  <div className="plan-item__head">
                    <button
                      type="button"
                      className={`plan-item__check ${item.selected ? 'is-on' : ''}`}
                      aria-label={item.selected ? `Remover ${item.title} do plano` : `Incluir ${item.title} no plano`}
                      onClick={() => updateItem(item.id, { selected: !item.selected })}
                    >
                      {item.selected && <Check size={14} />}
                    </button>
                    <EmojiPicker value={item.icon} onChange={(icon) => updateItem(item.id, { icon })} />
                    <input
                      className="plan-item__title"
                      value={item.title}
                      aria-label={`Nome do espaço ${item.title}`}
                      onChange={(event) => updateItem(item.id, { title: event.target.value })}
                    />
                    <IconButton label="Mover para cima" disabled={index === 0} onClick={() => nudgeItem(index, 'up')}>
                      <ChevronUp size={16} />
                    </IconButton>
                    <IconButton label="Mover para baixo" disabled={index === plan.length - 1} onClick={() => nudgeItem(index, 'down')}>
                      <ChevronDown size={16} />
                    </IconButton>
                  </div>
                  {item.children.length > 0 && (
                    <div className="plan-item__children">
                      {item.children.map((child) => (
                        <button
                          type="button"
                          key={child.id}
                          className={`plan-child ${child.selected ? 'is-selected' : ''}`}
                          onClick={() => updateItem(item.id, {
                            children: item.children.map((entry) =>
                              entry.id === child.id ? { ...entry, selected: !entry.selected } : entry,
                            ),
                          })}
                        >
                          <span>{child.icon}</span> {child.title}
                          {child.selected && <Check size={13} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <Button variant="secondary" full icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>
                Adicionar outro espaço
              </Button>
            </div>

            <div className="setup__footer">
              <div className="setup__footer-left">
                {hasWorkspace && (
                  <Button variant="ghost" onClick={actions.resumeWorkspace} icon={<ArrowLeft size={16} />}>
                    Voltar ao meu espaço
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setPhase('questions')} icon={<ArrowLeft size={16} />}>
                  Editar respostas
                </Button>
              </div>
              <Button variant="primary" onClick={() => actions.completeSetup(answers, plan)} icon={<Sparkles size={16} />}>
                Criar meu espaço
              </Button>
            </div>
          </div>
        )}
      </main>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Adicionar espaço"
        description="Escolha um modelo. Você poderá renomear e editar tudo depois."
      >
        <div className="template-picker">
          {TEMPLATES.map((template) => (
            <button
              key={template.key}
              type="button"
              disabled={plan.some((item) => item.templateKey === template.key)}
              onClick={() => addTemplate(template.key)}
            >
              <span className="template-picker__icon">{template.icon}</span>
              <span>
                <strong>{template.label}</strong>
                <small>{template.description}</small>
              </span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  )
}
