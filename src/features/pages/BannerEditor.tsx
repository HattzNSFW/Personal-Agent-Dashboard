import { useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react'
import type { BannerConfig, BannerOverlay, BannerRatio } from '../../types/domain'
import { Button } from '../../components/ui/Button'
import { Field, Segmented, Slider } from '../../components/ui/Controls'
import { Modal } from '../../components/ui/Modal'
import { DEFAULT_BANNER } from '../../lib/factory'
import { GALLERY } from '../../lib/gallery'
import { useWorkspace } from '../../state/context'
import { useAssetUrl } from '../../hooks/useAssetUrl'
import { Banner } from './Banner'

const COLORS = ['#2c3446', '#3f4d5c', '#273b45', '#4a3a52', '#1f3630', '#a46f52', '#7759bf', '#4f8162', '#d8d2c6', '#ece7f5']

interface BannerEditorProps {
  open: boolean
  value: BannerConfig | null
  onClose: () => void
  onSave: (value: BannerConfig | null) => void
}

export function BannerEditor({ open, value, onClose, onSave }: BannerEditorProps) {
  const { state, actions } = useWorkspace()
  const [draft, setDraft] = useState<BannerConfig>(value ?? { ...DEFAULT_BANNER, kind: 'color' })
  const fileRef = useRef<HTMLInputElement>(null)
  const previewUrl = useAssetUrl(draft.assetId)
  const imageAssets = state.assets.filter((asset) => asset.type.startsWith('image/'))

  const patch = (partial: Partial<BannerConfig>) => setDraft((current) => ({ ...current, ...partial }))

  const upload = async (file: File | undefined) => {
    if (!file) return
    try {
      const asset = await actions.addAsset(file, 'image')
      patch({ kind: 'image', assetId: asset.id, galleryId: null })
      actions.notify('Imagem adicionada à galeria local.')
    } catch (error) {
      actions.notify(error instanceof Error ? error.message : 'Não foi possível adicionar a imagem.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar capa"
      description="Escolha uma imagem, cor e ajuste o enquadramento. Nada é enviado para fora do navegador."
      size="lg"
      footer={
        <>
          <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => { onSave(null); onClose() }}>Remover capa</Button>
          <Button variant="ghost" icon={<RotateCcw size={15} />} onClick={() => setDraft({ ...DEFAULT_BANNER })}>Padrão</Button>
          <span style={{ flex: 1 }} />
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => { onSave(draft); onClose() }}>Aplicar</Button>
        </>
      }
    >
      <div className="banner-editor">
        <div className="banner-editor__preview">
          <span className="eyebrow">Prévia</span>
          <div className="banner-editor__frame">
            <Banner config={draft} />
            <div className="banner-editor__sample">
              <span>📄</span>
              <strong>Como sua página vai aparecer</strong>
            </div>
          </div>
          <p className="muted">Ajustes de posição, contraste e overlay são aplicados exatamente como aparecem aqui.</p>
        </div>

        <div className="banner-editor__controls">
          <Segmented
            ariaLabel="Tipo de capa"
            value={draft.kind}
            options={[{ value: 'color', label: 'Cor' }, { value: 'image', label: 'Imagem' }]}
            onChange={(kind) => patch({ kind })}
          />

          {draft.kind === 'color' ? (
            <div className="color-grid">
              {COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={draft.color === color ? 'is-active' : ''}
                  style={{ backgroundColor: color }}
                  aria-label={`Cor ${color}`}
                  onClick={() => patch({ color })}
                />
              ))}
              <label className="color-grid__custom" title="Cor personalizada">
                <input type="color" value={draft.color} onChange={(event) => patch({ color: event.target.value })} />
                +
              </label>
            </div>
          ) : (
            <>
              <Field label="Galeria disponível">
                <div className="gallery-grid">
                  {GALLERY.map((image) => (
                    <button
                      key={image.id}
                      type="button"
                      title={image.name}
                      className={draft.galleryId === image.id && !draft.assetId ? 'is-active' : ''}
                      onClick={() => patch({ galleryId: image.id, assetId: null })}
                    >
                      <img src={image.src} alt={image.name} />
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Imagens enviadas">
                <div className="gallery-grid">
                  {imageAssets.length === 0 && <p className="muted">Nenhuma imagem enviada ainda.</p>}
                  {imageAssets.map((asset) => (
                    <AssetThumb
                      key={asset.id}
                      assetId={asset.id}
                      name={asset.name}
                      active={draft.assetId === asset.id}
                      onClick={() => patch({ assetId: asset.id, galleryId: null })}
                    />
                  ))}
                </div>
              </Field>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                className="sr-only"
                onChange={(event) => {
                  void upload(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              <Button full icon={<ImagePlus size={16} />} onClick={() => fileRef.current?.click()}>Enviar imagem</Button>
              {previewUrl && <p className="muted">Imagem enviada pronta para uso.</p>}
            </>
          )}

          <Field label="Proporção">
            <Segmented
              ariaLabel="Proporção da capa"
              value={draft.ratio}
              options={[
                { value: 'wide', label: 'Larga' },
                { value: 'standard', label: 'Padrão' },
                { value: 'cinematic', label: 'Cinema' },
              ]}
              onChange={(ratio: BannerRatio) => patch({ ratio })}
            />
          </Field>

          {draft.kind === 'image' && (
            <>
              <Slider label="Posição horizontal" value={draft.positionX} min={0} max={100} suffix="%" onChange={(positionX) => patch({ positionX })} />
              <Slider label="Posição vertical" value={draft.positionY} min={0} max={100} suffix="%" onChange={(positionY) => patch({ positionY })} />
              <Slider label="Enquadramento" value={draft.zoom} min={1} max={2} step={0.05} suffix="×" onChange={(zoom) => patch({ zoom })} />
              <Slider label="Contraste" value={draft.contrast} min={80} max={180} suffix="%" onChange={(contrast) => patch({ contrast })} />
            </>
          )}

          <Field label="Overlay">
            <Segmented
              ariaLabel="Tipo de overlay"
              value={draft.overlay}
              options={[
                { value: 'none', label: 'Nenhum' },
                { value: 'dark', label: 'Escuro' },
                { value: 'light', label: 'Claro' },
              ]}
              onChange={(overlay: BannerOverlay) => patch({ overlay })}
            />
          </Field>
          {draft.overlay !== 'none' && (
            <Slider label="Intensidade" value={draft.overlayIntensity} min={0} max={90} suffix="%" onChange={(overlayIntensity) => patch({ overlayIntensity })} />
          )}
        </div>
      </div>
    </Modal>
  )
}

function AssetThumb({ assetId, name, active, onClick }: {
  assetId: string; name: string; active: boolean; onClick: () => void
}) {
  const url = useAssetUrl(assetId)
  return (
    <button type="button" className={active ? 'is-active' : ''} title={name} onClick={onClick}>
      {url ? <img src={url} alt={name} /> : <span>🖼️</span>}
    </button>
  )
}
